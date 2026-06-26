import type { Component, Dataflow, TrustBoundary } from "@workspace/db";

/**
 * Minimal Mermaid flowchart/graph parser.
 * Extracts nodes and edges; full semantic enrichment is done by the LLM.
 */
export function parseMermaid(source: string): {
  components: Component[];
  dataflows: Dataflow[];
  trustBoundaries: TrustBoundary[];
} {
  const components: Component[] = [];
  const dataflows: Dataflow[] = [];
  const trustBoundaries: TrustBoundary[] = [];

  const lines = source.split("\n").map((l) => l.trim()).filter(Boolean);

  let currentSubgraph: string | null = null;
  let subgraphCounter = 0;
  let flowCounter = 0;

  for (const line of lines) {
    if (/^(flowchart|graph)\s/i.test(line)) continue;

    const subgraphMatch = line.match(/^subgraph\s+(\S+)?(?:\["?([^"]+)"?\])?/);
    if (subgraphMatch) {
      const id = subgraphMatch[1] ?? `tb${++subgraphCounter}`;
      const label = subgraphMatch[2] ?? id;
      trustBoundaries.push({ id, label, description: "" });
      currentSubgraph = id;
      continue;
    }
    if (line === "end") { currentSubgraph = null; continue; }

    // Node definition: id["label"] or id[label]
    const nodeMatch = line.match(/^(\w+)\[["']?([^"'\]]+)["']?\]/);
    if (nodeMatch && !line.includes("-->") && !line.includes("---")) {
      components.push({
        id: nodeMatch[1],
        label: nodeMatch[2],
        kind: "process",
        trustBoundaryId: currentSubgraph ?? undefined,
        description: "",
      });
      continue;
    }

    // Edge: A -->|label| B or A --> B
    const edgeMatch = line.match(/^(\w+)\s*--[->]+\|?"?([^"|]*)"?\|?\s*(\w+)/);
    if (edgeMatch) {
      const [, src, label, tgt] = edgeMatch;
      // Ensure nodes exist
      if (!components.find((c) => c.id === src)) {
        components.push({ id: src, label: src, kind: "process", description: "" });
      }
      if (!components.find((c) => c.id === tgt)) {
        components.push({ id: tgt, label: tgt, kind: "process", description: "" });
      }
      dataflows.push({
        id: `f${++flowCounter}`,
        sourceId: src,
        targetId: tgt,
        label: label.trim() || `${src} → ${tgt}`,
        crossesTrustBoundary: false,
      });
    }
  }

  // Mark flows that cross trust boundaries
  for (const f of dataflows) {
    const srcComponent = components.find((c) => c.id === f.sourceId);
    const tgtComponent = components.find((c) => c.id === f.targetId);
    if (srcComponent?.trustBoundaryId !== tgtComponent?.trustBoundaryId) {
      f.crossesTrustBoundary = true;
    }
  }

  return { components, dataflows, trustBoundaries };
}
