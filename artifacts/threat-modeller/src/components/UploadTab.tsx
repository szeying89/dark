import { useState, useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import { api } from "../lib/api.js";

interface Props {
  sessionId: string;
  onAnalyze: () => void;
}

export function UploadTab({ sessionId, onAnalyze }: Props) {
  const [mermaidText, setMermaidText] = useState("");
  const [document, setDocument] = useState("");
  const [existingControls, setExistingControls] = useState("");
  const [impactTier, setImpactTier] = useState(4);
  const [inputMode, setInputMode] = useState<"prose" | "mermaid">("prose");
  const fileRef = useRef<HTMLInputElement>(null);

  const analyze = useMutation({
    mutationFn: () =>
      api.post(`/sessions/${sessionId}/analyze`, {
        document: inputMode === "prose" ? document : undefined,
        mermaid: inputMode === "mermaid" ? mermaidText : undefined,
        context: { existingControls: existingControls.split("\n").filter(Boolean), impactTier },
      }),
    onSuccess: onAnalyze,
  });

  return (
    <div className="space-y-6">
      <div className="bg-gray-900 rounded-lg p-5">
        <h2 className="text-lg font-semibold text-white mb-4">1. What are we working on?</h2>

        {/* Mode toggle */}
        <div className="flex gap-2 mb-4">
          {(["prose", "mermaid"] as const).map((mode) => (
            <button
              key={mode}
              className={`px-3 py-1.5 rounded text-sm ${inputMode === mode ? "bg-blue-600 text-white" : "bg-gray-800 text-gray-400 hover:text-white"}`}
              onClick={() => setInputMode(mode)}
            >
              {mode === "prose" ? "Prose / Document" : "Mermaid Diagram"}
            </button>
          ))}
        </div>

        {inputMode === "prose" ? (
          <textarea
            className="w-full h-40 bg-gray-800 text-gray-100 rounded p-3 text-sm border border-gray-700 focus:outline-none focus:border-blue-500 resize-none"
            placeholder="Describe your system architecture: components, data flows, users, external dependencies..."
            value={document}
            onChange={(e) => setDocument(e.target.value)}
          />
        ) : (
          <textarea
            className="w-full h-40 bg-gray-800 text-gray-100 font-mono rounded p-3 text-sm border border-gray-700 focus:outline-none focus:border-blue-500 resize-none"
            placeholder={`flowchart TB\n  User -->|HTTPS| WebApp\n  WebApp -->|SQL| Database`}
            value={mermaidText}
            onChange={(e) => setMermaidText(e.target.value)}
          />
        )}
      </div>

      {/* Context section */}
      <div className="bg-gray-900 rounded-lg p-5">
        <h2 className="text-lg font-semibold text-white mb-4">2. Add context (optional)</h2>
        <div>
          <label className="block text-sm text-gray-400 mb-1">Existing security controls (one per line)</label>
          <textarea
            className="w-full h-24 bg-gray-800 text-gray-100 rounded p-3 text-sm border border-gray-700 focus:outline-none focus:border-blue-500 resize-none"
            placeholder="WAF&#10;MFA enabled&#10;Encryption at rest&#10;Network segmentation"
            value={existingControls}
            onChange={(e) => setExistingControls(e.target.value)}
          />
        </div>
        <div className="mt-4">
          <label className="block text-sm text-gray-400 mb-1">Institution impact tier (CRI Impact Tiering Questionnaire)</label>
          <select
            className="w-full bg-gray-800 text-gray-100 rounded p-2.5 text-sm border border-gray-700 focus:outline-none focus:border-blue-500"
            value={impactTier}
            onChange={(e) => setImpactTier(Number(e.target.value))}
          >
            <option value={1}>Tier 1 — National/Super-National Impact</option>
            <option value={2}>Tier 2 — Subnational Impact</option>
            <option value={3}>Tier 3 — Sector Impact</option>
            <option value={4}>Tier 4 — Localized Impact</option>
          </select>
        </div>
      </div>

      {/* Analyse button */}
      <button
        className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white py-3 rounded-lg font-semibold text-sm transition-colors"
        disabled={(!document && !mermaidText) || analyze.isPending}
        onClick={() => analyze.mutate()}
      >
        {analyze.isPending ? "Starting analysis…" : "Analyse System →"}
      </button>

      {analyze.isError && (
        <p className="text-red-400 text-sm">{String((analyze.error as Error).message)}</p>
      )}
    </div>
  );
}
