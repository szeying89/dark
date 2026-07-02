const MODEL_NAME = "Xenova/bge-small-en-v1.5";
const DIMENSIONS = 384;

let _embedder: ((texts: string[], options?: object) => Promise<{ data: Float32Array }[]>) | null = null;

async function getEmbedder() {
  if (!_embedder) {
    // Lazy import: @xenova/transformers pulls in native deps (sharp) that the
    // API server must not require at boot — only when embeddings are used.
    // @ts-expect-error - @xenova/transformers has no bundled types
    const { pipeline, env } = await import("@xenova/transformers");
    env.allowLocalModels = true;
    env.allowRemoteModels = true;
    _embedder = await pipeline("feature-extraction", MODEL_NAME);
  }
  return _embedder;
}

/**
 * Embeds a single text chunk and returns a float32 vector of dimension 384.
 */
export async function embedText(text: string): Promise<number[]> {
  const embedder = await getEmbedder();
  const result = await embedder([text], { pooling: "mean", normalize: true });
  return Array.from(result[0].data);
}

/**
 * Embeds multiple texts in a single batch.
 */
export async function embedBatch(texts: string[]): Promise<number[][]> {
  const embedder = await getEmbedder();
  const results = await embedder(texts, { pooling: "mean", normalize: true });
  return results.map((r: { data: Float32Array }) => Array.from(r.data));
}

export { DIMENSIONS, MODEL_NAME };
