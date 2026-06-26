import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api.js";
import mermaid from "mermaid";

interface Props { sessionId: string }

export function ArchitectureTab({ sessionId }: Props) {
  const { data: model, isLoading } = useQuery({
    queryKey: ["architecture", sessionId],
    queryFn: () => api.get<any>(`/sessions/${sessionId}/architecture`),
  });

  const containerRef = useRef<HTMLDivElement>(null);
  const [selectedComponent, setSelectedComponent] = useState<any>(null);

  useEffect(() => {
    if (!model?.mermaidSource || !containerRef.current) return;

    mermaid.initialize({ startOnLoad: false, theme: "dark" });
    mermaid
      .render("dfd-diagram", model.mermaidSource)
      .then(({ svg }) => {
        if (containerRef.current) {
          containerRef.current.innerHTML = svg;
        }
      })
      .catch(console.error);
  }, [model?.mermaidSource]);

  if (isLoading) return <div className="text-gray-400 py-8 text-center">Loading architecture model…</div>;
  if (!model) return <div className="text-gray-500 py-8 text-center">Architecture model not yet generated. Run analysis first.</div>;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-4 text-sm">
        <StatCard label="Components" value={model.components?.length ?? 0} />
        <StatCard label="Dataflows" value={model.dataflows?.length ?? 0} />
        <StatCard label="Trust Boundaries" value={model.trustBoundaries?.length ?? 0} />
      </div>

      <div className="bg-gray-900 rounded-lg p-4">
        <h3 className="text-sm font-medium text-gray-400 mb-3">Data Flow Diagram</h3>
        <div ref={containerRef} className="overflow-auto" />
      </div>

      {model.assumptions?.length > 0 && (
        <div className="bg-gray-900 rounded-lg p-4">
          <h3 className="text-sm font-medium text-gray-400 mb-2">Architectural Assumptions</h3>
          <ul className="space-y-1">
            {model.assumptions.map((a: string, i: number) => (
              <li key={i} className="text-sm text-gray-300 flex gap-2">
                <span className="text-gray-500">•</span> {a}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Component list */}
      <div className="bg-gray-900 rounded-lg p-4">
        <h3 className="text-sm font-medium text-gray-400 mb-3">Components</h3>
        <div className="grid grid-cols-2 gap-2">
          {model.components?.map((c: any) => (
            <button
              key={c.id}
              className="text-left bg-gray-800 hover:bg-gray-700 rounded p-3 text-sm"
              onClick={() => setSelectedComponent(c)}
            >
              <div className="font-medium text-gray-200">{c.label}</div>
              <div className="text-gray-500 text-xs mt-0.5">{c.kind}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Selected component detail */}
      {selectedComponent && (
        <div className="fixed inset-y-0 right-0 w-80 bg-gray-900 border-l border-gray-800 p-5 overflow-y-auto">
          <button className="text-gray-500 hover:text-white mb-4 text-sm" onClick={() => setSelectedComponent(null)}>✕ Close</button>
          <h3 className="font-semibold text-white mb-1">{selectedComponent.label}</h3>
          <p className="text-gray-400 text-sm mb-3">{selectedComponent.kind}</p>
          {selectedComponent.description && <p className="text-gray-300 text-sm">{selectedComponent.description}</p>}
        </div>
      )}
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="bg-gray-900 rounded-lg p-4">
      <div className="text-2xl font-bold text-white">{value}</div>
      <div className="text-gray-400 text-sm mt-1">{label}</div>
    </div>
  );
}
