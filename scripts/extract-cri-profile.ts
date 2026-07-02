/**
 * Extracts the CRI Profile v2.2 workbook into a committed JSON used by the
 * risk agent's framework mapper.
 *
 * Source: artifacts/api-server/rules/frameworks/source/cri-profile-v2.2.xlsx
 * Output: artifacts/api-server/rules/frameworks/cri-profile-v2.2.json
 *
 * Run: pnpm --filter @workspace/scripts extract:cri
 */
import { readFileSync, writeFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import * as XLSX from "xlsx";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = join(root, "artifacts/api-server/rules/frameworks/source/cri-profile-v2.2.xlsx");
const OUTPUT = join(root, "artifacts/api-server/rules/frameworks/cri-profile-v2.2.json");

interface DiagnosticStatement {
  profileId: string;
  name: string;
  statement: string;
  function: string;
  subcategory: string;
  tiers: { t1: boolean; t2: boolean; t3: boolean; t4: boolean };
}

// Impact tiers per the workbook's "Impact Tiering Questionnaire" sheet.
// Weights are the platform's scoring multipliers (higher-impact institutions
// score closer to raw impact).
const IMPACT_TIERS = [
  { tier: 1, name: "National/Super-National Impact", weight: 1.0 },
  { tier: 2, name: "Subnational Impact", weight: 0.85 },
  { tier: 3, name: "Sector Impact", weight: 0.7 },
  { tier: 4, name: "Localized Impact", weight: 0.55 },
];

const wb = XLSX.read(readFileSync(SOURCE));
const ws = wb.Sheets["CRI Profile v2.2 Assessment"];
const rows: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1 });

const statements: DiagnosticStatement[] = [];
// Header row is row index 3 (0-based); data starts at index 4.
for (const row of rows.slice(4)) {
  const [outlineId, subcategory, profileId, name, statement, t1, t2, t3, t4] = row;
  if (!profileId || typeof profileId !== "string") continue;
  const fn = String(subcategory ?? "").split(" / ")[0].trim();
  statements.push({
    profileId: String(profileId).trim(),
    name: String(name ?? "").trim(),
    statement: String(statement ?? "").trim(),
    function: fn,
    subcategory: String(subcategory ?? "").trim(),
    tiers: {
      t1: String(t1).trim() === "Yes",
      t2: String(t2).trim() === "Yes",
      t3: String(t3).trim() === "Yes",
      t4: String(t4).trim() === "Yes",
    },
  });
}

const functions = [...new Set(statements.map((s) => s.function))];
const out = {
  source: "CRI Profile ver. 2.2 (Cyber Risk Institute)",
  extractedAt: new Date().toISOString(),
  functions,
  impactTiers: IMPACT_TIERS,
  statements,
};

writeFileSync(OUTPUT, JSON.stringify(out, null, 2));
console.log(`Wrote ${statements.length} diagnostic statements across ${functions.length} functions to ${OUTPUT}`);
if (statements.length !== 318) console.warn(`⚠ Expected 318 statements, got ${statements.length}`);
