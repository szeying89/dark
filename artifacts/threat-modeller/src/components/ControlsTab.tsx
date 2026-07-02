import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api.js";
import { RiskHeatmap } from "./RiskHeatmap.js";

interface Props { sessionId: string }

export function ControlsTab({ sessionId }: Props) {
  const { data: controls = [], isLoading } = useQuery<any[]>({
    queryKey: ["controls", sessionId],
    queryFn: () => api.get(`/sessions/${sessionId}/controls`),
  });
  const qc = useQueryClient();

  const resolveMitigation = useMutation({
    mutationFn: (id: string) => api.patch(`/mitigations/${id}/resolve`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["controls", sessionId] }),
  });

  if (isLoading) return <div className="text-gray-400 py-8 text-center">Loading controls…</div>;
  if (controls.length === 0) return <div className="text-gray-500 py-8 text-center">No control gaps identified yet.</div>;

  return (
    <div className="space-y-4">
      <RiskHeatmap sessionId={sessionId} />
      {controls.map(({ gap, mitigations }: any) => (
        <div key={gap.id} className="bg-gray-900 rounded-lg p-4 border border-gray-800">
          <p className="text-sm text-gray-200 font-medium mb-2">{gap.description}</p>

          {gap.missingControls?.length > 0 && (
            <div className="mb-3">
              <span className="text-xs font-medium text-red-400">Missing controls: </span>
              <span className="text-xs text-gray-400">{gap.missingControls.join(", ")}</span>
            </div>
          )}

          {gap.missingLayers?.length > 0 && (
            <div className="flex gap-2 mb-3">
              {["Prevent", "Detect", "Isolate", "Respond"].map((layer) => (
                <span key={layer} className={`text-xs px-2 py-0.5 rounded border ${gap.missingLayers.includes(layer) ? "border-red-700 text-red-400" : "border-green-800 text-green-400"}`}>{layer}</span>
              ))}
            </div>
          )}

          {mitigations.length > 0 && (
            <div className="space-y-2 mt-3">
              <p className="text-xs font-medium text-gray-500">Recommendations</p>
              {mitigations.map((m: any) => (
                <div key={m.id} className={`bg-gray-800 rounded p-3 text-sm ${m.resolved ? "opacity-50" : ""}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-medium text-gray-200">{m.title}</p>
                      <p className="text-gray-400 text-xs mt-1">{m.description}</p>
                      {m.mitreMitigations?.length > 0 && (
                        <div className="flex gap-1 mt-1 flex-wrap">
                          {m.mitreMitigations.map((mid: string) => <span key={mid} className="text-xs font-mono text-blue-400">{mid}</span>)}
                        </div>
                      )}
                    </div>
                    {!m.resolved && (
                      <button
                        className="shrink-0 text-xs bg-green-900 hover:bg-green-800 text-green-300 px-2 py-1 rounded border border-green-700"
                        onClick={() => resolveMitigation.mutate(m.id)}
                      >Mark resolved</button>
                    )}
                    {m.resolved && <span className="shrink-0 text-xs text-green-400">✓ Resolved</span>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
