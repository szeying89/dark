/**
 * 5×5 likelihood × impact risk heatmap, satisfying MAS TRM §4.5.2–4.5.3
 * (risk register + metrics highlighting highest-exposure assets).
 */

export const HEATMAP_BANDS = ["VL", "L", "M", "H", "VH"] as const;
export type HeatmapBand = (typeof HEATMAP_BANDS)[number];

export interface HeatmapCell {
  likelihoodBand: HeatmapBand;
  impactBand: HeatmapBand;
  count: number;
  pathIds: string[];
  dominantRapids: string | null;
}

export interface RiskHeatmap {
  bands: readonly HeatmapBand[];
  cells: HeatmapCell[]; // 25 cells, row-major likelihood × impact
  totalPaths: number;
}

export function band(value: number): HeatmapBand {
  if (value < 0.2) return "VL";
  if (value < 0.4) return "L";
  if (value < 0.6) return "M";
  if (value < 0.8) return "H";
  return "VH";
}

export function buildHeatmap(
  paths: { id: string; likelihood: number; impact: number; rapidsCategory: string }[]
): RiskHeatmap {
  const cells: HeatmapCell[] = [];
  for (const lb of HEATMAP_BANDS) {
    for (const ib of HEATMAP_BANDS) {
      cells.push({ likelihoodBand: lb, impactBand: ib, count: 0, pathIds: [], dominantRapids: null });
    }
  }
  const cellFor = (lb: HeatmapBand, ib: HeatmapBand) =>
    cells[HEATMAP_BANDS.indexOf(lb) * HEATMAP_BANDS.length + HEATMAP_BANDS.indexOf(ib)];

  const rapidsCount = new Map<HeatmapCell, Map<string, number>>();
  for (const p of paths) {
    const cell = cellFor(band(p.likelihood), band(p.impact));
    cell.count++;
    cell.pathIds.push(p.id);
    if (!rapidsCount.has(cell)) rapidsCount.set(cell, new Map());
    const rc = rapidsCount.get(cell)!;
    rc.set(p.rapidsCategory, (rc.get(p.rapidsCategory) ?? 0) + 1);
  }
  for (const [cell, rc] of rapidsCount) {
    cell.dominantRapids = [...rc.entries()].sort((a, b) => b[1] - a[1])[0][0];
  }

  return { bands: HEATMAP_BANDS, cells, totalPaths: paths.length };
}
