import type { RapidsCategory } from "./types.js";

/**
 * Derives a stable group key for an attack path.
 * Format: `<RAPIDS>|<first TTP id>|<last TTP id>`
 *
 * Collapses near-duplicate paths in the UI and enables deep-linking from
 * the Report tab to the Attack Paths tab.
 */
export function deriveGroupKey(
  rapidsCategory: RapidsCategory,
  killChain: Array<{ techniqueId: string }>
): string {
  if (killChain.length === 0) {
    return `${rapidsCategory}|unknown|unknown`;
  }
  const first = killChain[0].techniqueId;
  const last = killChain[killChain.length - 1].techniqueId;
  return `${rapidsCategory}|${first}|${last}`;
}
