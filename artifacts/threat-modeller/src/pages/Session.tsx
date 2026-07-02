import { useState, useEffect, useRef } from "react";
import { useParams } from "wouter";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, type Session, type AttackPath } from "../lib/api.js";
import { UploadTab } from "../components/UploadTab.js";
import { ArchitectureTab } from "../components/ArchitectureTab.js";
import { AttackPathsTab } from "../components/AttackPathsTab.js";
import { ControlsTab } from "../components/ControlsTab.js";
import { ReportTab } from "../components/ReportTab.js";

const TABS = ["upload", "architecture", "attack-paths", "controls", "report"] as const;
type Tab = typeof TABS[number];

export function SessionPage() {
  const params = useParams<{ projectId: string; sessionId: string }>();
  const { sessionId } = params;
  const [activeTab, setActiveTab] = useState<Tab>("upload");
  const [pipelineEvents, setPipelineEvents] = useState<any[]>([]);
  const qc = useQueryClient();

  const { data: session, isLoading } = useQuery<Session>({
    queryKey: ["session", sessionId],
    queryFn: () => api.get(`/sessions/${sessionId}`),
    refetchInterval: (query) => (query.state.data?.status === "running" ? 2000 : false),
  });

  // SSE connection for live pipeline progress
  useEffect(() => {
    if (session?.status !== "running") return;
    const es = new EventSource(`/api/sessions/${sessionId}/status`);
    es.onmessage = (e) => {
      const event = JSON.parse(e.data);
      setPipelineEvents((prev) => [...prev, event]);
      qc.invalidateQueries({ queryKey: ["session", sessionId] });
      if (event.stage === "complete" || event.stage === "error") es.close();
    };
    return () => es.close();
  }, [session?.status, sessionId]);

  const reassess = useMutation({
    mutationFn: () => api.post(`/sessions/${sessionId}/reassess`),
    onSuccess: () => { setPipelineEvents([]); qc.invalidateQueries({ queryKey: ["session", sessionId] }); },
  });

  if (isLoading) return <div className="flex items-center justify-center h-screen text-gray-400">Loading…</div>;
  if (!session) return <div className="flex items-center justify-center h-screen text-gray-400">Session not found</div>;

  const isRunning = session.status === "running";
  const isComplete = session.status === "complete";

  return (
    <div className="max-w-7xl mx-auto p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-white">{session.name}</h1>
          <p className="text-gray-400 text-sm mt-1">
            Status: <span className={isRunning ? "text-blue-400" : isComplete ? "text-green-400" : "text-gray-400"}>{session.status}</span>
            {session.pipelineStep && ` — ${session.pipelineStep}`}
          </p>
        </div>
        {isComplete && (
          <button
            className="bg-gray-700 hover:bg-gray-600 text-white px-4 py-2 rounded text-sm"
            onClick={() => reassess.mutate()}
          >
            Re-assess
          </button>
        )}
      </div>

      {/* Progress stepper (while running) */}
      {isRunning && pipelineEvents.length > 0 && (
        <div className="bg-gray-900 rounded-lg p-4 mb-6">
          <p className="text-sm text-gray-400 mb-2">Pipeline progress</p>
          <div className="space-y-1">
            {pipelineEvents.map((e, i) => (
              <div key={i} className="flex items-center gap-3 text-sm">
                <div className="w-32 text-gray-400">{e.stage}</div>
                <div className="flex-1 bg-gray-800 rounded-full h-1.5">
                  <div className="bg-blue-500 h-1.5 rounded-full" style={{ width: `${e.progress}%` }} />
                </div>
                <div className="text-gray-500 text-xs w-8">{e.progress}%</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab navigation */}
      <div className="flex gap-1 mb-6 border-b border-gray-800">
        {TABS.map((tab) => (
          <button
            key={tab}
            className={`px-4 py-2 text-sm capitalize rounded-t transition-colors ${
              activeTab === tab ? "bg-gray-800 text-white border-b-2 border-blue-500" : "text-gray-500 hover:text-gray-300"
            }`}
            onClick={() => setActiveTab(tab)}
          >
            {tab.replace("-", " ")}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {activeTab === "upload" && <UploadTab sessionId={sessionId} onAnalyze={() => { qc.invalidateQueries({ queryKey: ["session", sessionId] }); setActiveTab("architecture"); }} />}
      {activeTab === "architecture" && <ArchitectureTab sessionId={sessionId} />}
      {activeTab === "attack-paths" && <AttackPathsTab sessionId={sessionId} />}
      {activeTab === "controls" && <ControlsTab sessionId={sessionId} />}
      {activeTab === "report" && <ReportTab sessionId={sessionId} />}
    </div>
  );
}
