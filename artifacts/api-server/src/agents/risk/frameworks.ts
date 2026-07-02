import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import type { KillChainStep } from "@workspace/db";

/**
 * Framework mapper: grounds risk scoring in CRI Profile v2.2 and the
 * MAS TRM Guidelines (Jan 2021). Deterministic — no LLM calls.
 *
 * Data files live in rules/frameworks/ and are hot-reloadable via
 * POST /api/admin/rules/reload (reloadFrameworks()).
 */

const FRAMEWORKS_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../rules/frameworks"
);

export interface CriStatement {
  profileId: string;
  name: string;
  statement: string;
  function: string;
  subcategory: string;
  tiers: { t1: boolean; t2: boolean; t3: boolean; t4: boolean };
}

export interface CriProfile {
  functions: string[];
  impactTiers: { tier: number; name: string; weight: number }[];
  statements: CriStatement[];
}

export interface MasTrmSection {
  section: string;
  title: string;
  subsections: { ref: string; title: string }[];
  paragraphs: string[];
  rapids: string[];
  tactics: string[];
  keywords: string[];
}

export interface MasTrm {
  impactFacets: string[]; // MAS TRM §4.3.1: financial, operational, legal, reputational, regulatory
  sections: MasTrmSection[];
}

export interface FrameworkRefs {
  criStatements: string[];      // CRI Profile IDs, e.g. "PR.AA-01.01"
  masTrmSections: string[];     // e.g. "§9 Access Control"
  impactTier: number;           // 1–4 per CRI Impact Tiering Questionnaire
  coverageRatio: number;        // 0–1: mapped PROTECT/DETECT statements covered by existing controls
}

// MITRE tactic → CRI function affinity. Kill-chain tactics select which CRI
// functions' statements are relevant to a path.
const TACTIC_CRI_FUNCTIONS: Record<string, string[]> = {
  "initial-access": ["PROTECT", "IDENTIFY"],
  "execution": ["PROTECT", "DETECT"],
  "persistence": ["PROTECT", "DETECT"],
  "privilege-escalation": ["PROTECT"],
  "defense-evasion": ["DETECT"],
  "credential-access": ["PROTECT"],
  "discovery": ["DETECT"],
  "lateral-movement": ["PROTECT", "DETECT"],
  "collection": ["PROTECT", "DETECT"],
  "command-and-control": ["DETECT"],
  "exfiltration": ["DETECT", "RESPOND"],
  "impact": ["RESPOND", "RECOVER"],
};

let criProfile: CriProfile | null = null;
let masTrm: MasTrm | null = null;

export function loadFrameworks(): { cri: CriProfile; mas: MasTrm } {
  if (!criProfile) {
    criProfile = JSON.parse(readFileSync(join(FRAMEWORKS_DIR, "cri-profile-v2.2.json"), "utf-8"));
  }
  if (!masTrm) {
    masTrm = JSON.parse(readFileSync(join(FRAMEWORKS_DIR, "mas-trm-2021.json"), "utf-8"));
  }
  return { cri: criProfile!, mas: masTrm! };
}

export function reloadFrameworks(): void {
  criProfile = null;
  masTrm = null;
  loadFrameworks();
}

function normalizeTactic(tactic: string): string {
  return tactic.toLowerCase().trim().replace(/\s+/g, "-");
}

/**
 * Maps an attack path to relevant CRI diagnostic statements and MAS TRM
 * sections via kill-chain tactics, RAPIDS category, and scenario keywords.
 */
export function mapPathToFrameworks(path: {
  killChain: KillChainStep[];
  rapidsCategory: string;
  scenario: string;
}): { criStatements: CriStatement[]; masTrmSections: MasTrmSection[] } {
  const { cri, mas } = loadFrameworks();

  const tactics = new Set(path.killChain.map((s) => normalizeTactic(s.tactic)));
  const scenarioLower = path.scenario.toLowerCase();

  // CRI: pick statements from functions implicated by the path's tactics.
  const relevantFunctions = new Set<string>();
  for (const t of tactics) {
    for (const fn of TACTIC_CRI_FUNCTIONS[t] ?? []) relevantFunctions.add(fn);
  }
  const criStatements = cri.statements.filter((s) => relevantFunctions.has(s.function));

  // MAS TRM: section matches on RAPIDS letter, tactic overlap, or scenario keyword.
  const masTrmSections = mas.sections.filter((sec) => {
    if (sec.rapids.includes(path.rapidsCategory)) return true;
    if (sec.tactics.some((t) => tactics.has(t))) return true;
    return sec.keywords.some((k) => scenarioLower.includes(k.toLowerCase()));
  });

  return { criStatements, masTrmSections };
}

/**
 * CRI Impact Tiering Questionnaire tier (1 National/Super-National … 4 Localized).
 * Defaults to Tier 4 when the session context does not specify one.
 */
export function deriveImpactTier(sessionContext: Record<string, unknown> | null | undefined): {
  tier: number;
  name: string;
  weight: number;
} {
  const { cri } = loadFrameworks();
  const requested = Number((sessionContext as any)?.impactTier);
  const tier = cri.impactTiers.find((t) => t.tier === requested) ?? cri.impactTiers.find((t) => t.tier === 4)!;
  return tier;
}

/**
 * Fraction of the path's mapped PROTECT/DETECT statements that are covered
 * by the session's declared existing controls (keyword match on statement name).
 */
export function computeControlCoverage(
  criStatements: CriStatement[],
  existingControls: string[]
): number {
  const preventDetect = criStatements.filter(
    (s) => s.function === "PROTECT" || s.function === "DETECT"
  );
  if (!preventDetect.length || !existingControls.length) return 0;
  const controlsLower = existingControls.map((c) => c.toLowerCase());
  const covered = preventDetect.filter((s) => {
    const nameLower = s.name.toLowerCase();
    return controlsLower.some(
      (c) => nameLower.includes(c) || c.split(/\s+/).some((w) => w.length > 3 && nameLower.includes(w))
    );
  });
  return covered.length / preventDetect.length;
}
