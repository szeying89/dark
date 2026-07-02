import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api.js";

interface HeatmapCell {
  likelihoodBand: string;
  impactBand: string;
  count: number;
  pathIds: string[];
  dominantRapids: string | null;
}

interface HeatmapPayload {
  heatmap: { bands: string[]; cells: HeatmapCell[]; totalPaths: number };
  frameworkSummary: {
    impactTier: number | null;
    topMasTrmSections: { ref: string; count: number }[];
    topUncoveredCriStatements: { ref: string; count: number }[];
  };
}

const BANDS = ["VL", "L", "M", "H", "VH"];
const BAND_LABELS: Record<string, string> = {
  VL: "Very Low", L: "Low", M: "Medium", H: "High", VH: "Very High",
};

// Sequential single-hue ramp (red, light→dark anchored for dark surface).
// Severity = likelihood band × impact band position; 0-count cells stay on surface.
const SEVERITY_RAMP = [
  "#4a1d1d", "#6b2020", "#8c2424", "#b03030", "#d43d3d",
];

function severityColor(li: number, ii: number): string {
  // 0..8 combined index → 5 ramp steps
  const idx = Math.min(4, Math.floor(((li + ii) / 8) * 5));
  return SEVERITY_RAMP[idx];
}

export function RiskHeatmap({ sessionId }: { sessionId: string }) {
  const { data, isLoading } = useQuery<HeatmapPayload>({
    queryKey: ["risk-heatmap", sessionId],
    queryFn: () => api.get(`/sessions/${sessionId}/risk-heatmap`),
    retry: false,
  });

  if (isLoading) return <p className="text-gray-500 text-sm">Loading risk heatmap…</p>;
  if (!data?.heatmap) return null;

  const { heatmap, frameworkSummary } = data;
  const cellFor = (lb: string, ib: string) =>
    heatmap.cells.find((c) => c.likelihoodBand === lb && c.impactBand === ib);

  return (
    <div className="bg-gray-900 rounded-lg p-5">
      <div className="flex items-baseline justify-between mb-4">
        <h3 className="text-base font-semibold text-white">
          Risk Heatmap <span className="text-gray-500 font-normal text-sm">likelihood × impact · {heatmap.totalPaths} paths</span>
        </h3>
        {frameworkSummary.impactTier && (
          <span className="text-xs text-gray-400">CRI Impact Tier {frameworkSummary.impactTier}</span>
        )}
      </div>

      <div className="overflow-x-auto">
        <div className="inline-grid gap-0.5" style={{ gridTemplateColumns: "auto repeat(5, minmax(3.5rem, 1fr))" }}>
          {/* header row: impact bands */}
          <div />
          {BANDS.map((ib) => (
            <div key={ib} className="text-center text-xs text-gray-400 pb-1" title={`Impact: ${BAND_LABELS[ib]}`}>{ib}</div>
          ))}
          {/* rows: likelihood high → low */}
          {[...BANDS].reverse().map((lb, ri) => {
            const li = 4 - ri;
            return [
              <div key={`${lb}-label`} className="text-xs text-gray-400 pr-2 flex items-center justify-end" title={`Likelihood: ${BAND_LABELS[lb]}`}>{lb}</div>,
              ...BANDS.map((ib, ii) => {
                const cell = cellFor(lb, ib);
                const count = cell?.count ?? 0;
                const active = count > 0;
                return (
                  <a
                    key={`${lb}-${ib}`}
                    href={active ? `#tab=attack-paths&paths=${cell!.pathIds.join(",")}` : undefined}
                    className={`h-12 rounded flex flex-col items-center justify-center transition-transform ${active ? "hover:scale-105 cursor-pointer" : ""}`}
                    style={{ backgroundColor: active ? severityColor(li, ii) : "#1f2937" }}
                    title={
                      active
                        ? `${count} path${count > 1 ? "s" : ""} — likelihood ${BAND_LABELS[lb]}, impact ${BAND_LABELS[ib]}${cell!.dominantRapids ? ` · mostly RAPIDS:${cell!.dominantRapids}` : ""}`
                        : `No paths — likelihood ${BAND_LABELS[lb]}, impact ${BAND_LABELS[ib]}`
                    }
                  >
                    {active && (
                      <>
                        <span className="text-white text-sm font-semibold">{count}</span>
                        {cell!.dominantRapids && <span className="text-white/70 text-[10px]">{cell!.dominantRapids}</span>}
                      </>
                    )}
                  </a>
                );
              }),
            ];
          })}
        </div>
        <div className="flex justify-between text-[11px] text-gray-500 mt-1 pl-8 max-w-sm">
          <span>Impact →</span>
          <span>↑ Likelihood</span>
        </div>
      </div>

      {(frameworkSummary.topMasTrmSections.length > 0 || frameworkSummary.topUncoveredCriStatements.length > 0) && (
        <div className="grid md:grid-cols-2 gap-4 mt-5 text-sm">
          <div>
            <h4 className="text-gray-300 font-medium mb-1.5">Most implicated MAS TRM sections</h4>
            <ul className="text-gray-400 space-y-0.5 text-xs">
              {frameworkSummary.topMasTrmSections.slice(0, 5).map((s) => (
                <li key={s.ref}>{s.ref} <span className="text-gray-600">({s.count})</span></li>
              ))}
            </ul>
          </div>
          <div>
            <h4 className="text-gray-300 font-medium mb-1.5">Top uncovered CRI statements</h4>
            <ul className="text-gray-400 space-y-0.5 text-xs">
              {frameworkSummary.topUncoveredCriStatements.slice(0, 5).map((s) => (
                <li key={s.ref}>{s.ref} <span className="text-gray-600">({s.count})</span></li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
