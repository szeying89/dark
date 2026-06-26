import { readdir, readFile } from "fs/promises";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import matter from "gray-matter";
import type { Component, Dataflow } from "@workspace/db";
import type { RapidsLetter } from "./rapids.js";
import type { DraftAttackPath } from "./types.js";
import { deriveGroupKey } from "@workspace/report-contracts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const RULES_DIR = join(__dirname, "../../../../rules/v1");

export interface RuleDescriptor {
  id: string;
  rapids: RapidsLetter;
  componentTypes?: string[];
  ttp: string;
  tactic: string;
  name: string;
  body: string;
  keywords?: string[];
}

let loadedRules: RuleDescriptor[] = [];

async function loadRulesFromDir(dir: string): Promise<RuleDescriptor[]> {
  const rules: RuleDescriptor[] = [];
  let files: string[];
  try {
    files = await readdir(dir);
  } catch {
    return rules;
  }
  for (const file of files) {
    if (!file.endsWith(".md")) continue;
    const content = await readFile(join(dir, file), "utf-8");
    const { data, content: body } = matter(content);
    if (data.id && data.rapids && data.ttp) {
      rules.push({
        id: data.id,
        rapids: data.rapids as RapidsLetter,
        componentTypes: data.component_types ?? [],
        ttp: data.ttp,
        tactic: data.tactic ?? "impact",
        name: data.name ?? file.replace(".md", ""),
        body: body.trim(),
        keywords: data.keywords ?? [],
      });
    }
  }
  return rules;
}

export async function reloadRules(): Promise<number> {
  const rapids = await loadRulesFromDir(join(RULES_DIR, "rapids"));
  const misconfig = await loadRulesFromDir(join(RULES_DIR, "misconfig"));
  loadedRules = [...rapids, ...misconfig];
  console.log(`Loaded ${loadedRules.length} rules`);
  return loadedRules.length;
}

// Load rules on module initialisation
reloadRules().catch((err) => console.warn("Rule load warning:", err));

/**
 * Runs all loaded rules against the system model.
 * Returns deterministic attack path drafts flagged ruleEngineTriggered=true.
 */
export function runRulePass(
  components: Component[],
  dataflows: Dataflow[],
  existingControls: string[]
): DraftAttackPath[] {
  const paths: DraftAttackPath[] = [];

  for (const rule of loadedRules) {
    const matches = components.filter((c) => ruleMatches(rule, c, existingControls));
    for (const component of matches) {
      const groupKey = deriveGroupKey(rule.rapids, [
        { techniqueId: "T1190" },
        { techniqueId: rule.ttp },
      ]);
      paths.push({
        ttpId: rule.ttp,
        killChain: [
          { stepNumber: 1, tactic: "initial-access", technique: "Exploit Public-Facing Application", techniqueId: "T1190", description: "Initial access via exposed interface", entityIds: [] },
          { stepNumber: 2, tactic: rule.tactic, technique: rule.name, techniqueId: rule.ttp, description: rule.body.split("\n")[0] ?? rule.name, entityIds: [component.id] },
        ],
        scenario: `Attacker → ${rule.name} → ${component.label}`,
        entryComponentId: component.id,
        rapidsCategory: rule.rapids,
        groupKey,
        ruleEngineTriggered: true,
        llmAugmented: false,
      });
    }
  }

  return paths;
}

function ruleMatches(rule: RuleDescriptor, component: Component, existingControls: string[]): boolean {
  // Type-based matching
  if (rule.componentTypes?.length && !rule.componentTypes.includes(component.kind)) {
    // Fall through to keyword matching
  } else if (rule.componentTypes?.length) {
    return true;
  }

  // Keyword matching against description
  if (rule.keywords?.length && component.description) {
    const desc = component.description.toLowerCase();
    return rule.keywords.some((kw) => desc.includes(kw.toLowerCase()));
  }

  return false;
}
