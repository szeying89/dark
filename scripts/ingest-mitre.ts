/**
 * One-off MITRE ATT&CK STIX ingestion script.
 * Downloads Enterprise ATT&CK, ATLAS, and ICS STIX bundles,
 * embeds each technique with Xenova/bge-small-en-v1.5,
 * and stores in the mitre_techniques pgvector table.
 *
 * Usage: tsx scripts/ingest-mitre.ts
 */

import { createDb } from "../lib/db/src/database.js";
import { mitreTechniques } from "../lib/db/src/schema.js";
import { embedText } from "../lib/embeddings/src/index.js";
import { eq } from "drizzle-orm";

const STIX_SOURCES = [
  {
    url: "https://raw.githubusercontent.com/mitre/cti/master/enterprise-attack/enterprise-attack.json",
    source: "ATT&CK",
  },
  {
    url: "https://raw.githubusercontent.com/mitre/cti/master/ics-attack/ics-attack.json",
    source: "ICS",
  },
];

// RAPIDS hint mapping: tactic → RAPIDS letter
const TACTIC_TO_RAPIDS: Record<string, string> = {
  "initial-access": "A",
  "execution": "A",
  "persistence": "S",
  "privilege-escalation": "A",
  "defense-evasion": "A",
  "credential-access": "P",
  "discovery": "I",
  "lateral-movement": "R",
  "collection": "I",
  "exfiltration": "I",
  "impact": "R",
  "resource-development": "S",
  "reconnaissance": "P",
};

interface StixObject {
  type: string;
  id: string;
  name: string;
  description?: string;
  kill_chain_phases?: { kill_chain_name: string; phase_name: string }[];
  x_mitre_platforms?: string[];
  x_mitre_data_sources?: string[];
  external_references?: { source_name: string; external_id?: string }[];
}

async function main() {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) throw new Error("DATABASE_URL required");

  const db = createDb(dbUrl);

  for (const { url, source } of STIX_SOURCES) {
    console.log(`Fetching ${source} from ${url}...`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to fetch ${url}: ${res.status}`);
    const bundle = await res.json() as { objects: StixObject[] };

    const techniques = bundle.objects.filter((o) => o.type === "attack-pattern");
    console.log(`  Found ${techniques.length} techniques`);

    for (const technique of techniques) {
      const extRef = technique.external_references?.find((r) => r.source_name === "mitre-attack" || r.source_name === "mitre-ics-attack" || r.source_name === "mitre-atlas");
      const techniqueId = extRef?.external_id;
      if (!techniqueId) continue;

      const tactic = technique.kill_chain_phases?.[0]?.phase_name ?? "unknown";
      const rapidsHint = TACTIC_TO_RAPIDS[tactic] ?? null;

      const text = [
        `[${techniqueId}] ${technique.name}`,
        `Tactic: ${tactic}`,
        `Source: ${source}`,
        technique.description ? `Description: ${technique.description.slice(0, 500)}` : "",
        technique.x_mitre_platforms ? `Platforms: ${technique.x_mitre_platforms.join(", ")}` : "",
        technique.x_mitre_data_sources ? `Data sources: ${technique.x_mitre_data_sources.join(", ")}` : "",
      ].filter(Boolean).join("\n");

      console.log(`  Embedding ${techniqueId}: ${technique.name}`);
      const embedding = await embedText(text);

      await db
        .insert(mitreTechniques)
        .values({ techniqueId, name: technique.name, tactic, source, text, embedding, rapidsHint })
        .onConflictDoUpdate({
          target: mitreTechniques.techniqueId,
          set: { name: technique.name, tactic, text, embedding, rapidsHint },
        });
    }

    console.log(`  Done: ${source}`);
  }

  console.log("MITRE ingestion complete");
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
