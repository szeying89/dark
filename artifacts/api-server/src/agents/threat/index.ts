import { agentRegistry } from "../registry.js";
import {
  getDb,
  attackPaths,
  controlGaps,
  isEntity,
  type Component,
  type Dataflow,
} from "@workspace/db";
import { eq } from "drizzle-orm";
import { runRulePass } from "./rules.js";
import { runRapidsGeneratorPass } from "./generator.js";
import { runOtherThreatsPass } from "./other.js";
import type { DraftAttackPath } from "./types.js";

agentRegistry.register({
  name: "threat",
  dependsOn: ["architect"],
  outputs: ["attackPathIds"],
  handler: async (state) => {
    const { sessionId, systemModel, sessionContext } = state as {
      sessionId: string;
      systemModel: { components: Component[]; dataflows: Dataflow[]; assumptions: string[] };
      sessionContext: Record<string, unknown>;
    };

    const db = getDb();
    const { components, dataflows } = systemModel;
    const existingControls = (sessionContext.existingControls as string[]) ?? [];

    // Pass 1: Deterministic rule engine (no LLM/embeddings — always runs)
    const rulePaths = runRulePass(components, dataflows, existingControls);

    // Pass 2: RAPIDS LLM generator. LLM/embedding-backed — degrade to the
    // deterministic rule paths if the model or vector store is unavailable
    // rather than failing the whole pipeline.
    let generatedPaths: DraftAttackPath[] = [];
    try {
      generatedPaths = await runRapidsGeneratorPass(components, dataflows, rulePaths, sessionContext);
    } catch (err) {
      console.warn("RAPIDS generator pass unavailable — continuing with rule-pack paths:", err instanceof Error ? err.message : err);
    }

    // Pass 3: Other architecture-specific threats (also LLM/embedding-backed)
    let otherPaths: DraftAttackPath[] = [];
    try {
      otherPaths = await runOtherThreatsPass(components, dataflows, [...rulePaths, ...generatedPaths]);
    } catch (err) {
      console.warn("Other-threats pass unavailable — skipping:", err instanceof Error ? err.message : err);
    }

    const allDrafts: DraftAttackPath[] = [...rulePaths, ...generatedPaths, ...otherPaths];

    // Control assessment: mark paths with zero gaps as addressed
    // (Real gap detection happens in mitigation agent; here we do a heuristic pre-check)
    const markedAddressed = allDrafts.filter((d) =>
      existingControls.some((ctrl) => d.scenario.toLowerCase().includes(ctrl.toLowerCase()))
    );

    // Persist all attack paths
    const insertedIds: string[] = [];
    for (const draft of allDrafts) {
      const [row] = await db
        .insert(attackPaths)
        .values({
          sessionId,
          ttpId: draft.ttpId,
          killChain: draft.killChain,
          scenario: draft.scenario,
          entryComponentId: draft.entryComponentId,
          rapidsCategory: draft.rapidsCategory,
          groupKey: draft.groupKey,
          ruleEngineTriggered: draft.ruleEngineTriggered,
          llmAugmented: draft.llmAugmented,
          inapplicable: draft.inapplicable ?? false,
          inapplicableRationale: draft.inapplicableRationale,
          strideTags: draft.strideTags ?? [],
          markedAddressed: markedAddressed.includes(draft),
        })
        .returning({ id: attackPaths.id });
      insertedIds.push(row.id);
    }

    return {
      attackPathIds: insertedIds,
      allDrafts,
      ruleEngineCount: rulePaths.length,
      llmCount: generatedPaths.length,
    };
  },
});
