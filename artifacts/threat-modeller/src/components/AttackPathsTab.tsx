import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, type AttackPath } from "../lib/api.js";

const RAPIDS_COLOURS: Record<string, string> = {
  R: "bg-red-900 text-red-300 border-red-700",
  A: "bg-orange-900 text-orange-300 border-orange-700",
  P: "bg-yellow-900 text-yellow-300 border-yellow-700",
  I: "bg-purple-900 text-purple-300 border-purple-700",
  D: "bg-blue-900 text-blue-300 border-blue-700",
  S: "bg-green-900 text-green-300 border-green-700",
};

const RAPIDS_NAMES: Record<string, string> = {
  R: "Ransomware", A: "Application", P: "Phishing", I: "Insider", D: "DoS", S: "Supply Chain",
};

const RISK_COLOURS: Record<string, string> = {
  VH: "text-red-400", H: "text-orange-400", M: "text-yellow-400", L: "text-green-400", VL: "text-gray-400",
};

interface Props { sessionId: string }

export function AttackPathsTab({ sessionId }: Props) {
  const [rapidsFilter, setRapidsFilter] = useState<string>("all");
  const [showAddressed, setShowAddressed] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [showDiagnostics, setShowDiagnostics] = useState(false);

  const { data, isLoading } = useQuery<{ attackPaths: AttackPath[]; ruleEngineCount: number; llmCount: number }>({
    queryKey: ["attack-paths", sessionId, rapidsFilter],
    queryFn: () => {
      const qs = rapidsFilter !== "all" ? `?rapids=${rapidsFilter}&addressed=${showAddressed}` : `?addressed=${showAddressed}`;
      return api.get(`/sessions/${sessionId}/attack-paths${qs}`);
    },
  });

  const paths = data?.attackPaths ?? [];
  const activePaths = paths.filter((p) => !p.inapplicable);
  const byRapids = activePaths.reduce<Record<string, AttackPath[]>>((acc, p) => {
    (acc[p.rapidsCategory] ??= []).push(p);
    return acc;
  }, {});

  if (isLoading) return <div className="text-gray-400 py-8 text-center">Loading attack paths…</div>;

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="flex flex-wrap gap-2 items-center">
        <button className={`px-3 py-1 rounded text-sm ${rapidsFilter === "all" ? "bg-blue-600 text-white" : "bg-gray-800 text-gray-400"}`} onClick={() => setRapidsFilter("all")}>All</button>
        {["R", "A", "P", "I", "D", "S"].map((l) => (
          <button key={l} className={`px-3 py-1 rounded text-sm border ${RAPIDS_COLOURS[l]} ${rapidsFilter === l ? "opacity-100" : "opacity-60"}`} onClick={() => setRapidsFilter(rapidsFilter === l ? "all" : l)}>{l} — {RAPIDS_NAMES[l]}</button>
        ))}
        <button className={`ml-auto px-3 py-1 rounded text-sm ${showDiagnostics ? "bg-gray-700 text-white" : "bg-gray-800 text-gray-400"}`} onClick={() => setShowDiagnostics(!showDiagnostics)}>Diagnostics</button>
      </div>

      {/* Diagnostics panel */}
      {showDiagnostics && (
        <div className="bg-gray-900 rounded-lg p-4 text-sm space-y-2">
          <div className="font-medium text-gray-300">Pipeline diagnostics</div>
          <div className="grid grid-cols-4 gap-3">
            <Stat label="Total" value={paths.length} />
            <Stat label="Active" value={activePaths.length} />
            <Stat label="Addressed" value={paths.filter((p) => p.markedAddressed).length} />
            <Stat label="Rule Engine" value={data?.ruleEngineCount ?? 0} />
          </div>
        </div>
      )}

      {/* Attack path groups */}
      {Object.entries(byRapids).map(([letter, letterPaths]) => (
        <div key={letter} className="space-y-2">
          <h3 className="flex items-center gap-2 text-sm font-medium text-gray-400">
            <span className={`px-2 py-0.5 rounded border text-xs ${RAPIDS_COLOURS[letter]}`}>{letter}</span>
            {RAPIDS_NAMES[letter]} — {letterPaths?.length ?? 0} paths
          </h3>
          {(letterPaths ?? []).map((path) => (
            <AttackPathCard
              key={path.id}
              path={path}
              expanded={expanded === path.id}
              onToggle={() => setExpanded(expanded === path.id ? null : path.id)}
            />
          ))}
        </div>
      ))}

      {activePaths.length === 0 && (
        <p className="text-gray-500 text-center py-12">No attack paths generated yet. Run analysis first.</p>
      )}
    </div>
  );
}

function AttackPathCard({ path, expanded, onToggle }: { path: AttackPath; expanded: boolean; onToggle: () => void }) {
  return (
    <div className="bg-gray-900 rounded-lg border border-gray-800 overflow-hidden">
      <button className="w-full text-left p-4 hover:bg-gray-800/50 transition-colors" onClick={onToggle}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1">
            <p className="text-sm text-gray-200 font-medium">{path.scenario}</p>
            <div className="flex gap-2 mt-2 flex-wrap">
              {path.strideTags?.map((t) => <span key={t} className="text-xs bg-gray-800 text-gray-400 px-2 py-0.5 rounded">{t}</span>)}
              {path.ruleEngineTriggered && <span className="text-xs bg-gray-800 text-blue-400 px-2 py-0.5 rounded">Rule</span>}
              {path.llmAugmented && <span className="text-xs bg-gray-800 text-purple-400 px-2 py-0.5 rounded">LLM</span>}
            </div>
          </div>
          <div className={`text-sm font-bold ${RISK_COLOURS[path.riskScore ?? "VL"]}`}>{path.riskScore ?? "—"}</div>
        </div>
      </button>

      {expanded && (
        <div className="border-t border-gray-800 p-4">
          <div className="text-xs font-medium text-gray-500 mb-2">Kill Chain ({path.killChain.length} steps)</div>
          <div className="space-y-2">
            {path.killChain.map((step: any) => (
              <div key={step.stepNumber} className="flex gap-3 text-sm">
                <span className="text-gray-500 w-4 shrink-0">{step.stepNumber}.</span>
                <div>
                  <span className="text-blue-400 font-mono text-xs">[{step.techniqueId}]</span>
                  <span className="text-gray-200 ml-2">{step.technique}</span>
                  <span className="text-gray-500 ml-2 text-xs">({step.tactic})</span>
                  <p className="text-gray-400 text-xs mt-0.5">{step.description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="bg-gray-800 rounded p-2 text-center">
      <div className="text-lg font-bold text-white">{value}</div>
      <div className="text-gray-400 text-xs">{label}</div>
    </div>
  );
}
