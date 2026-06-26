import { deterministicChat } from "@workspace/integrations-openai-ai-server";
import { isEntity, type Component, type Dataflow } from "@workspace/db";
import { retrieveTechniques } from "./retriever.js";
import { deriveGroupKey } from "@workspace/report-contracts";
import type { DraftAttackPath } from "./types.js";

/**
 * Sweeps for architecture-specific threats outside the RAPIDS taxonomy:
 * AI/ML prompt injection, container escape, identity-federation drift, etc.
 * Bounded by a 32-technique candidate pool.
 */
export async function runOtherThreatsPass(
  components: Component[],
  dataflows: Dataflow[],
  existingPaths: DraftAttackPath[]
): Promise<DraftAttackPath[]> {
  const chunks = await retrieveTechniques("container escape prompt injection identity federation supply chain ML model", "A", 32);

  const prompt = `System components: ${components.map((c) => `${c.id}:${c.label}(${c.kind})`).join(", ")}
Dataflows: ${dataflows.map((f) => `${f.sourceId}→${f.targetId}:${f.label}`).join(", ")}

Identify architecture-specific threats OUTSIDE the RAPIDS R/A/P/I/D/S taxonomy.
Examples: AI/ML prompt injection, container escape, identity-federation drift, cryptographic weakness, race conditions.
Emit ONE attack path per distinct threat vector.

Grounding chunks (use ONLY these IDs):
${chunks.slice(0, 32).map((c) => `[${c.techniqueId}] ${c.name} (${c.tactic})`).join("\n")}

Return JSON: { "attackPaths": [{ "title": string, "description": string, "techniqueId": string, "tactic": string, "affectedComponentIds": [string] }] }`;

  const raw = await deterministicChat(
    [
      { role: "system", content: "You are a senior threat modeller. Output only valid JSON." },
      { role: "user", content: prompt },
    ],
    { responseFormat: "json", maxTokens: 2048 }
  );

  let parsed: any;
  try { parsed = JSON.parse(raw); } catch { return []; }

  const paths: DraftAttackPath[] = [];
  const entities = components.filter(isEntity);

  for (const ap of parsed.attackPaths ?? []) {
    const groupKey = deriveGroupKey("A", [{ techniqueId: ap.techniqueId ?? "T0000" }]);
    if (existingPaths.some((p) => p.groupKey === groupKey) || paths.some((p) => p.groupKey === groupKey)) continue;

    const entryEntity = entities[0];
    paths.push({
      ttpId: ap.techniqueId ?? "T0000",
      killChain: [
        { stepNumber: 1, tactic: ap.tactic ?? "initial-access", technique: ap.title, techniqueId: ap.techniqueId ?? "T0000", description: ap.description, entityIds: ap.affectedComponentIds ?? [] },
      ],
      scenario: `Other threat: ${ap.title}`,
      entryComponentId: entryEntity?.id ?? components[0]?.id ?? "",
      rapidsCategory: "A",
      groupKey,
      ruleEngineTriggered: false,
      llmAugmented: true,
    });
  }

  return paths;
}
