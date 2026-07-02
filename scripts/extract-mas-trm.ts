/**
 * Extracts the MAS Technology Risk Management Guidelines (18 January 2021)
 * into a committed JSON used by the risk agent's framework mapper.
 *
 * Requires `pdftotext` (poppler-utils) on PATH.
 *
 * Source: artifacts/api-server/rules/frameworks/source/mas-trm-guidelines-2021.pdf
 * Output: artifacts/api-server/rules/frameworks/mas-trm-2021.json
 *
 * Run: pnpm --filter @workspace/scripts extract:mas-trm
 */
import { execFileSync } from "child_process";
import { writeFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = join(root, "artifacts/api-server/rules/frameworks/source/mas-trm-guidelines-2021.pdf");
const OUTPUT = join(root, "artifacts/api-server/rules/frameworks/mas-trm-2021.json");

/**
 * Curated mapping layer: MAS TRM section → RAPIDS letters and MITRE tactics.
 * Titles and paragraph refs are extracted from the PDF; only the rapids/
 * tactics/keywords columns below are analyst-curated.
 */
const SECTION_MAP: Record<string, { rapids: string[]; tactics: string[]; keywords: string[] }> = {
  "3":  { rapids: ["S", "I"], tactics: [], keywords: ["governance", "board", "third party", "vendor", "outsourcing", "awareness", "training", "background"] },
  "4":  { rapids: [], tactics: [], keywords: ["risk framework", "risk assessment", "risk register", "risk treatment"] },
  "5":  { rapids: ["A"], tactics: ["initial-access"], keywords: ["security-by-design", "sdlc", "acquisition", "system design", "testing", "acceptance"] },
  "6":  { rapids: ["A", "S"], tactics: ["initial-access", "execution"], keywords: ["secure coding", "code review", "application security", "api", "devsecops", "dependency", "library", "end user computing"] },
  "7":  { rapids: ["A", "R"], tactics: ["persistence", "execution"], keywords: ["patch", "change management", "incident management", "configuration", "release", "technology refresh"] },
  "8":  { rapids: ["D", "R"], tactics: ["impact"], keywords: ["availability", "resilience", "disaster recovery", "backup", "data centre", "tvra", "failover", "recovery"] },
  "9":  { rapids: ["I", "A", "P"], tactics: ["credential-access", "privilege-escalation", "initial-access", "lateral-movement"], keywords: ["access control", "privileged", "remote access", "least privilege", "password", "authentication", "mfa", "credential"] },
  "10": { rapids: ["R", "A"], tactics: ["credential-access", "collection"], keywords: ["cryptography", "encryption", "key management", "tls", "certificate", "algorithm"] },
  "11": { rapids: ["R", "A", "D"], tactics: ["exfiltration", "collection", "lateral-movement", "defense-evasion"], keywords: ["data security", "network security", "system security", "virtualisation", "container", "iot", "segmentation", "dlp", "hardening", "firewall", "waf"] },
  "12": { rapids: ["R", "P", "D"], tactics: ["discovery", "command-and-control", "exfiltration", "impact"], keywords: ["threat intelligence", "monitoring", "detection", "siem", "incident response", "cyber event", "logging"] },
  "13": { rapids: ["A"], tactics: ["initial-access", "discovery"], keywords: ["vulnerability assessment", "penetration testing", "cyber exercise", "adversarial simulation", "red team", "remediation"] },
  "14": { rapids: ["P", "A"], tactics: ["initial-access", "credential-access"], keywords: ["online financial services", "customer authentication", "transaction signing", "fraud monitoring", "phishing", "customer education"] },
  "15": { rapids: [], tactics: [], keywords: ["audit"] },
  "Annex A": { rapids: ["A"], tactics: ["initial-access"], keywords: ["application security testing", "injection", "xss", "owasp"] },
  "Annex B": { rapids: ["I", "P"], tactics: ["initial-access"], keywords: ["byod", "mobile device", "endpoint"] },
  "Annex C": { rapids: ["P", "A"], tactics: ["initial-access", "credential-access"], keywords: ["mobile application", "app security", "tampering"] },
};

const text = execFileSync("pdftotext", [SOURCE, "-"], { encoding: "utf-8", maxBuffer: 32 * 1024 * 1024 });
const lines = text.split("\n").map((l) => l.trim());

interface Section {
  section: string;
  title: string;
  subsections: { ref: string; title: string }[];
  paragraphs: string[];
  rapids: string[];
  tactics: string[];
  keywords: string[];
}

const sections = new Map<string, Section>();

function ensureSection(num: string, title: string): Section {
  if (!sections.has(num)) {
    const map = SECTION_MAP[num] ?? { rapids: [], tactics: [], keywords: [] };
    sections.set(num, { section: num, title, subsections: [], paragraphs: [], ...map });
  }
  return sections.get(num)!;
}

// Parse the table of contents (before the body) for section/subsection titles,
// then sweep the body for paragraph refs like "9.1.2".
const tocEntry = /^(\d{1,2})(?:\.(\d{1,2}))?\s*$/;
const dotted = /\.{4,}\s*\d+\s*$/;

for (let i = 0; i < lines.length; i++) {
  const line = lines[i];
  // TOC lines render as "9.1" then next non-empty line "User Access Management ..... 33"
  const tocm = line.match(/^(\d{1,2})(\.\d{1,2})?$/);
  if (tocm && i < 350) {
    let j = i + 1;
    while (j < lines.length && !lines[j]) j++;
    const titleLine = lines[j] ?? "";
    if (dotted.test(titleLine)) {
      const title = titleLine.replace(dotted, "").trim();
      const top = tocm[1];
      if (!tocm[2]) ensureSection(top, title);
      else if (sections.has(top)) sections.get(top)!.subsections.push({ ref: tocm[1] + tocm[2], title });
      continue;
    }
  }
  // Single-line TOC entries: "10 Cryptography ..... 36" / "10.1 Cryptographic Key Management ..... 36"
  const inline = line.match(/^(\d{1,2})(\.\d{1,2})?\s+(.+?)\s*\.{4,}\s*\d+\s*$/);
  if (inline && i < 350) {
    const [, top, sub, title] = inline;
    if (!sub) ensureSection(top, title);
    else if (sections.has(top)) sections.get(top)!.subsections.push({ ref: top + sub, title });
    continue;
  }
  // Annex TOC lines: "Annex A: Application Security Testing ..... 54"
  const annexm = line.match(/^Annex ([A-C]):\s*(.+?)\s*\.{4,}\s*\d+\s*$/);
  if (annexm) { ensureSection(`Annex ${annexm[1]}`, annexm[2]); continue; }
  // Body paragraph refs: "4.3.1" alone or "10.1.1 The FI should ..." inline
  const pm = line.match(/^(\d{1,2})\.(\d{1,2})\.(\d{1,2})(?:\s|$)/);
  if (pm && sections.has(pm[1])) {
    const s = sections.get(pm[1])!;
    const ref = `${pm[1]}.${pm[2]}.${pm[3]}`;
    if (!s.paragraphs.includes(ref)) s.paragraphs.push(ref);
  }
}

const out = {
  source: "MAS Technology Risk Management Guidelines, 18 January 2021",
  extractedAt: new Date().toISOString(),
  impactFacets: ["financial", "operational", "legal", "reputational", "regulatory"], // §4.3.1
  sections: [...sections.values()],
};

writeFileSync(OUTPUT, JSON.stringify(out, null, 2));
console.log(`Wrote ${out.sections.length} sections to ${OUTPUT}`);
for (const s of out.sections) {
  console.log(`  §${s.section} ${s.title} — ${s.subsections.length} subsections, ${s.paragraphs.length} paragraphs`);
}
