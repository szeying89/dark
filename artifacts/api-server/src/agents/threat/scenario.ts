import type { Component } from "@workspace/db";
import type { DraftAttackPath } from "./types.js";

/**
 * Derives a one-sentence scenario headline for a draft attack path.
 * Format: "<entity> → <verb> → <target> → <impact>"
 */
export function deriveScenarioForDraft(
  draft: Partial<DraftAttackPath>,
  components: Component[]
): string {
  const entry = components.find((c) => c.id === draft.entryComponentId);
  const entryLabel = entry?.label ?? "External Actor";

  const firstStep = draft.killChain?.[0];
  const lastStep = draft.killChain?.[draft.killChain.length - 1];

  const target = components.find(
    (c) => lastStep?.entityIds?.includes(c.id)
  )?.label ?? "target system";

  const impact = lastStep?.technique ?? "data compromise";
  const verb = firstStep?.technique ?? "attack";

  return `${entryLabel} → ${verb} → ${target} → ${impact}`;
}
