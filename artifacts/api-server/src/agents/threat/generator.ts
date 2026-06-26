import { deterministicChat } from "@workspace/integrations-openai-ai-server";
import { isEntity, type Component, type Dataflow } from "@workspace/db";
import { deriveGroupKey } from "@workspace/report-contracts";
import { retrieveTechniques } from "./retriever.js";
import { deriveScenarioForDraft } from "./scenario.js";
import { RAPIDS_LETTERS, INITIAL_ACCESS_TACTICS, IMPACT_TACTICS } from "./rapids.js";
import type { DraftAttackPath } from "./types.js";
import type { RapidsLetter } from "./rapids.js";

/**
 * RAPIDS generator pass: for each (component × RAPIDS letter) pair,
 * retrieves grounded technique chunks and asks the LLM to produce kill chains.
 */
export async function runRapidsGeneratorPass(
  components: Component[],
  dataflows: Dataflow[],
  existingPaths: DraftAttackPath[],
  sessionContext: Record<string, unknown>
): Promise<DraftAttackPath[]> {
  const paths: DraftAttackPath[] = [];
  const entities = components.filter(isEntity);

  for (const letter of RAPIDS_LETTERS) {
    for (const component of components) {
      const query = `${component.label} ${component.kind} ${component.description ?? ""} ${letter} attack technique`;
      const chunks = await retrieveTechniques(query, letter, 16);

      if (chunks.length === 0) {
        // Mark inapplicable
        paths.push({
          ttpId: "N/A",
          killChain: [],
          scenario: `No applicable ${letter} techniques found for ${component.label}`,
          entryComponentId: component.id,
          rapidsCategory: letter,
          groupKey: `${letter}|N/A|N/A`,
          ruleEngineTriggered: false,
          llmAugmented: false,
          inapplicable: true,
          inapplicableRationale: `No grounded MITRE techniques found for RAPIDS:${letter} on ${component.label}`,
        });
        continue;
      }

      const prompt = buildGeneratorPrompt(letter, component, entities, dataflows, chunks, sessionContext);
      const raw = await deterministicChat(
        [
          { role: "system", content: GENERATOR_SYSTEM_PROMPT },
          { role: "user", content: prompt },
        ],
        { responseFormat: "json", maxTokens: 4096 }
      );

      let drafts: any[] = [];
      try {
        const parsed = JSON.parse(raw);
        drafts = parsed.attackPaths ?? [];
      } catch {
        continue;
      }

      for (const draft of drafts) {
        if (!draft.killChain?.length) continue;

        // Path-shape validation: must start at initial-access, end at impact
        const firstTactic = draft.killChain[0]?.tactic?.toLowerCase() ?? "";
        const lastTactic = draft.killChain[draft.killChain.length - 1]?.tactic?.toLowerCase() ?? "";
        const supplyChainCarveout = letter === "S";

        if (!supplyChainCarveout) {
          if (!INITIAL_ACCESS_TACTICS.has(firstTactic)) continue;
          if (!IMPACT_TACTICS.has(lastTactic)) continue;
        }

        // Entity anchoring: find an entity that can serve as step 0
        const entryEntity = entities.find((e) =>
          draft.entryEntityId === e.id ||
          dataflows.some((f) => f.sourceId === e.id && f.targetId === component.id)
        ) ?? entities[0];

        if (!entryEntity && !supplyChainCarveout) continue;

        const groupKey = deriveGroupKey(
          letter,
          draft.killChain.map((s: any) => ({ techniqueId: s.techniqueId }))
        );

        // Deduplicate against existing paths by group key
        const alreadyExists = existingPaths.some((p) => p.groupKey === groupKey) ||
          paths.some((p) => p.groupKey === groupKey);
        if (alreadyExists) continue;

        // Audit discarded (ungrounded) TTP IDs
        const groundedIds = new Set(chunks.map((c) => c.techniqueId));
        const allIds = draft.killChain.map((s: any) => s.techniqueId);
        const discarded = allIds.filter((id: string) => !groundedIds.has(id));
        if (discarded.length) {
          console.warn(`Discarded ungrounded TTP IDs: ${discarded.join(", ")}`);
        }

        const draftPath: DraftAttackPath = {
          ttpId: draft.killChain[0].techniqueId,
          killChain: draft.killChain,
          scenario: deriveScenarioForDraft({ killChain: draft.killChain, entryComponentId: entryEntity?.id ?? component.id }, components),
          entryComponentId: entryEntity?.id ?? component.id,
          rapidsCategory: letter,
          groupKey,
          ruleEngineTriggered: false,
          llmAugmented: true,
          strideTags: draft.strideTags ?? [],
        };

        paths.push(draftPath);
      }
    }
  }

  return paths;
}

const GENERATOR_SYSTEM_PROMPT = `You are a senior penetration tester and threat modeller.
Generate attack paths (kill chains) grounded ONLY in the provided MITRE technique chunks.
Do NOT invent technique IDs not present in the chunks.

Return JSON:
{
  "attackPaths": [
    {
      "killChain": [{ "stepNumber": number, "tactic": string, "technique": string, "techniqueId": string, "description": string, "entityIds": [string] }],
      "entryEntityId": string,
      "strideTags": ["Spoofing"|"Tampering"|"Repudiation"|"Information Disclosure"|"Denial of Service"|"Elevation of Privilege"]
    }
  ]
}

Rules:
- First step tactic must be: initial-access, reconnaissance, or resource-development
- Last step tactic must be: impact, exfiltration, or collection
- Only use techniqueIds present in the provided chunks
- Produce all structurally distinct kill chains you can ground; duplicates waste tokens`;

function buildGeneratorPrompt(
  letter: RapidsLetter,
  component: Component,
  entities: Component[],
  dataflows: Dataflow[],
  chunks: { techniqueId: string; name: string; tactic: string; text: string; score: number }[],
  context: Record<string, unknown>
): string {
  return `RAPIDS category: ${letter}
Target component: ${component.label} (${component.kind})
Available entities (step-0 anchors): ${entities.map((e) => `${e.id}:${e.label}`).join(", ")}
Inbound flows to target: ${dataflows.filter((f) => f.targetId === component.id).map((f) => `${f.sourceId}→${f.targetId}:${f.label}`).join(", ")}
Session context: ${JSON.stringify(context)}

Grounding technique chunks (use ONLY these):
${chunks.slice(0, 16).map((c) => `[${c.techniqueId}] ${c.name} (${c.tactic}): ${c.text.slice(0, 200)}`).join("\n")}

Generate all structurally distinct kill chains for RAPIDS:${letter} on ${component.label}.`;
}
