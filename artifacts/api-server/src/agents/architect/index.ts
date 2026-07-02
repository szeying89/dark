import { agentRegistry } from "../registry.js";
import { getDb, architectureModels, Component, Dataflow, TrustBoundary } from "@workspace/db";
import { eq } from "drizzle-orm";
import { deterministicChat } from "@workspace/integrations-openai-ai-server";
import { parseMermaid } from "./mermaid.js";

agentRegistry.register({
  name: "architect",
  dependsOn: [],
  outputs: ["systemModel"],
  handler: async (state) => {
    const { sessionId, inputDocument, mermaidSource } = state as {
      sessionId: string;
      inputDocument: string;
      mermaidSource?: string;
    };

    const db = getDb();

    // Try to extract DFD from Mermaid first, then fall back to LLM extraction
    let components: Component[] = [];
    let dataflows: Dataflow[] = [];
    let trustBoundaries: TrustBoundary[] = [];
    let assumptions: string[] = [];

    const mermaidInput = mermaidSource ?? (inputDocument.includes("graph ") || inputDocument.includes("flowchart") ? inputDocument : undefined);

    if (mermaidInput) {
      const parsed = parseMermaid(mermaidInput);
      components = parsed.components;
      dataflows = parsed.dataflows;
      trustBoundaries = parsed.trustBoundaries;
    }

    // Enrich via LLM (always — to fill in gaps, infer trust boundaries, properties).
    // If the LLM is unreachable or returns malformed output, fall back to the
    // deterministic Mermaid parse; only fail hard when there is nothing to fall
    // back to (prose-only input requires LLM extraction).
    const prompt = buildExtractionPrompt(inputDocument, components, dataflows, trustBoundaries);
    try {
      const raw = await deterministicChat(
        [
          { role: "system", content: ARCHITECT_SYSTEM_PROMPT },
          { role: "user", content: prompt },
        ],
        { responseFormat: "json", maxTokens: 8192 }
      );
      const parsed = JSON.parse(raw);
      if (parsed.components?.length) components = parsed.components;
      if (parsed.dataflows?.length) dataflows = parsed.dataflows;
      if (parsed.trustBoundaries?.length) trustBoundaries = parsed.trustBoundaries;
      if (parsed.assumptions?.length) assumptions = parsed.assumptions;
    } catch (err) {
      if (!components.length) {
        throw new Error(`Architect requires LLM extraction for prose input, and the call failed: ${err instanceof Error ? err.message : err}`);
      }
      console.warn("Architect LLM enrichment unavailable — using Mermaid parse only:", err instanceof Error ? err.message : err);
      assumptions = ["Architecture model derived from Mermaid diagram only — LLM enrichment failed"];
    }

    const mermaidOut = generateMermaid(components, dataflows, trustBoundaries);

    // Upsert architecture model
    const existing = await db.select().from(architectureModels).where(eq(architectureModels.sessionId, sessionId));
    if (existing.length) {
      await db.update(architectureModels).set({ components, dataflows, trustBoundaries, mermaidSource: mermaidOut, assumptions }).where(eq(architectureModels.sessionId, sessionId));
    } else {
      await db.insert(architectureModels).values({ sessionId, components, dataflows, trustBoundaries, mermaidSource: mermaidOut, assumptions });
    }

    return { systemModel: { components, dataflows, trustBoundaries, assumptions, mermaidSource: mermaidOut } };
  },
});

const ARCHITECT_SYSTEM_PROMPT = `You are a senior security architect specialising in threat modelling.
Extract a structured data-flow diagram (DFD) from the provided system description.

Return ONLY valid JSON matching this schema:
{
  "components": [{ "id": string, "label": string, "kind": "process"|"datastore"|"external_entity"|"actor"|"service", "trustBoundaryId": string|null, "description": string, "properties": {} }],
  "dataflows": [{ "id": string, "sourceId": string, "targetId": string, "label": string, "protocol": string|null, "encrypted": boolean|null, "authentication": string|null, "crossesTrustBoundary": boolean, "carriesPii": boolean }],
  "trustBoundaries": [{ "id": string, "label": string, "description": string }],
  "assumptions": [string]
}

Rules:
- Every external user, browser, mobile app, identity provider, or third-party service = kind "external_entity" or "actor"
- Identify ALL data flows, including implicit ones (e.g. log shipping, health checks)
- Mark crossesTrustBoundary=true whenever a flow crosses a network zone, internet boundary, or trust zone
- assumptions: list everything you inferred that isn't stated explicitly`;

function buildExtractionPrompt(doc: string, existing: Component[], flows: Dataflow[], boundaries: TrustBoundary[]): string {
  const parts = [`System description:\n${doc}`];
  if (existing.length) {
    parts.push(`Pre-extracted from Mermaid (enrich and correct):\nComponents: ${JSON.stringify(existing)}\nFlows: ${JSON.stringify(flows)}\nBoundaries: ${JSON.stringify(boundaries)}`);
  }
  return parts.join("\n\n");
}

function generateMermaid(components: Component[], dataflows: Dataflow[], boundaries: TrustBoundary[]): string {
  const lines = ["flowchart TB"];
  for (const b of boundaries) {
    const members = components.filter((c) => c.trustBoundaryId === b.id).map((c) => `    ${c.id}["${c.label}"]`);
    if (members.length) {
      lines.push(`  subgraph ${b.id}["${b.label}"]`);
      lines.push(...members);
      lines.push("  end");
    }
  }
  for (const c of components.filter((c) => !c.trustBoundaryId)) {
    lines.push(`  ${c.id}["${c.label}"]`);
  }
  for (const f of dataflows) {
    lines.push(`  ${f.sourceId} -->|"${f.label}"| ${f.targetId}`);
  }
  return lines.join("\n");
}
