import type { KillChainStep } from "@workspace/db";
import type { RapidsLetter } from "./rapids.js";

export interface DraftAttackPath {
  ttpId: string;
  killChain: KillChainStep[];
  scenario: string;
  entryComponentId: string;
  rapidsCategory: RapidsLetter;
  groupKey: string;
  ruleEngineTriggered: boolean;
  llmAugmented: boolean;
  inapplicable?: boolean;
  inapplicableRationale?: string;
  strideTags?: string[];
}
