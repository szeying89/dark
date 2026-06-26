import { getDb } from "@workspace/db";
import { embedText } from "@workspace/embeddings";
import type { RapidsLetter } from "./rapids.js";

export interface TechniqueChunk {
  techniqueId: string;
  name: string;
  tactic: string;
  source: string;
  text: string;
  score: number;
}

/**
 * Retrieves top-k MITRE technique chunks from pgvector for a given query.
 * Filters by RAPIDS hint when provided.
 */
export async function retrieveTechniques(
  query: string,
  rapidsLetter: RapidsLetter,
  topK = 16
): Promise<TechniqueChunk[]> {
  const db = getDb();
  const embedding = await embedText(query);

  // pgvector cosine similarity search via raw SQL
  const result = await (db as any).execute(`
    SELECT technique_id, name, tactic, source, text,
           1 - (embedding <=> $1::vector) AS score
    FROM mitre_techniques
    WHERE rapids_hint = $2 OR rapids_hint IS NULL
    ORDER BY embedding <=> $1::vector
    LIMIT $3
  `, [`[${embedding.join(",")}]`, rapidsLetter, topK]);

  return (result.rows ?? result).map((r: any) => ({
    techniqueId: r.technique_id,
    name: r.name,
    tactic: r.tactic,
    source: r.source,
    text: r.text,
    score: Number(r.score),
  }));
}
