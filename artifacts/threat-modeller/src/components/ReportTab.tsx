import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api.js";
import ReactMarkdown from "react-markdown";
import { RiskHeatmap } from "./RiskHeatmap.js";

type Audience = "executive" | "ciso" | "technical";

interface Props { sessionId: string }

const AUDIENCE_LABELS: Record<Audience, string> = {
  executive: "Executive", ciso: "CISO", technical: "Technical",
};

const EXPORT_FORMATS = [
  { key: "pdf", label: "PDF" },
  { key: "markdown", label: "Markdown" },
  { key: "json", label: "JSON" },
  { key: "threats.json", label: "threats.json" },
  { key: "attack-paths.json", label: "attack-paths.json" },
  { key: "risk-register.csv", label: "Risk Register CSV" },
];

export function ReportTab({ sessionId }: Props) {
  const [audience, setAudience] = useState<Audience>("executive");

  const { data: report, isLoading } = useQuery<any>({
    queryKey: ["report", sessionId, audience],
    queryFn: () => api.get(`/sessions/${sessionId}/report?audience=${audience}`),
  });

  const handleExport = (format: string) => {
    window.open(`/api/sessions/${sessionId}/export/${format}`, "_blank");
  };

  const confidence = report?.confidenceScore;

  return (
    <div className="space-y-4">
      {/* Audience tabs + confidence badge */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex gap-1">
          {(["executive", "ciso", "technical"] as Audience[]).map((a) => (
            <button
              key={a}
              className={`px-4 py-2 rounded text-sm ${audience === a ? "bg-gray-700 text-white" : "bg-gray-900 text-gray-400 hover:text-white"}`}
              onClick={() => setAudience(a)}
            >
              {AUDIENCE_LABELS[a]}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          {confidence && <ConfidenceBadge score={confidence} />}
          {/* Export dropdown */}
          <div className="relative group">
            <button className="bg-gray-800 hover:bg-gray-700 text-white px-3 py-1.5 rounded text-sm flex items-center gap-1">
              Export ▾
            </button>
            <div className="absolute right-0 top-full mt-1 bg-gray-800 border border-gray-700 rounded-lg shadow-xl z-10 hidden group-hover:block min-w-[180px]">
              {EXPORT_FORMATS.map(({ key, label }) => (
                <button key={key} className="block w-full text-left px-4 py-2 text-sm text-gray-300 hover:bg-gray-700 hover:text-white" onClick={() => handleExport(key)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Risk heatmap (CISO view) */}
      {audience === "ciso" && <RiskHeatmap sessionId={sessionId} />}

      {/* Report content */}
      {isLoading && <div className="text-gray-400 py-8 text-center">Loading report…</div>}
      {!isLoading && !report && <div className="text-gray-500 py-8 text-center">Report not yet generated. Run analysis first.</div>}
      {report?.markdown && (
        <div className="bg-gray-900 rounded-lg p-6 prose prose-invert prose-sm max-w-none">
          <ReactMarkdown>{report.markdown}</ReactMarkdown>
        </div>
      )}
    </div>
  );
}

function ConfidenceBadge({ score }: { score: any }) {
  const colours: Record<string, string> = {
    "Very High": "bg-green-900 text-green-300 border-green-700",
    "High": "bg-blue-900 text-blue-300 border-blue-700",
    "Medium": "bg-yellow-900 text-yellow-300 border-yellow-700",
    "Low": "bg-orange-900 text-orange-300 border-orange-700",
    "Very Low": "bg-red-900 text-red-300 border-red-700",
  };
  return (
    <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full border text-sm ${colours[score.label] ?? colours["Medium"]}`}>
      <span className="font-bold">{score.overall}%</span>
      <span>{score.label} Confidence</span>
    </div>
  );
}
