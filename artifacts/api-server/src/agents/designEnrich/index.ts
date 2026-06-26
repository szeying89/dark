import { agentRegistry } from "../registry.js";
import { getDb, architectureModels, attackPaths } from "@workspace/db";
import { eq } from "drizzle-orm";
import { deterministicChat } from "@workspace/integrations-openai-ai-server";

agentRegistry.register({
  name: "design_enrich",
  dependsOn: ["risk"],
  outputs: ["enrichedAssumptions"],
  handler: async (state) => {
    const { sessionId } = state as { sessionId: string };
    const db = getDb();

    const [model] = await db.select().from(architectureModels).where(eq(architectureModels.sessionId, sessionId));
    if (!model) return { enrichedAssumptions: [] };

    const paths = await db.select().from(attackPaths).where(eq(attackPaths.sessionId, sessionId));

    const prompt = `System architecture:
Components: ${JSON.stringify(model.components)}
Dataflows: ${JSON.stringify(model.dataflows)}
Trust boundaries: ${JSON.stringify(model.trustBoundaries)}
Existing assumptions: ${JSON.stringify(model.assumptions)}

Attack paths identified: ${paths.length} paths across RAPIDS categories: ${[...new Set(paths.map((p) => p.rapidsCategory))].join(", ")}

Tasks:
1. Add any implicit architectural assumptions not previously stated
2. Identify dataflows that should be refined (e.g., missing protocols, unclear encryption status)
3. Flag any design deltas (e.g., missing components like WAF, API gateway, logging)

Return JSON:
{
  "additionalAssumptions": [string],
  "dataflowRefinements": [{ "flowId": string, "suggestion": string }],
  "designDeltas": [{ "description": string, "severity": "high"|"medium"|"low" }]
}`;

    let enriched: any = {};
    try {
      const raw = await deterministicChat(
        [
          { role: "system", content: "You are a security architect. Output only valid JSON." },
          { role: "user", content: prompt },
        ],
        { responseFormat: "json", maxTokens: 2048 }
      );
      enriched = JSON.parse(raw);
    } catch { /* fallback */ }

    const allAssumptions = [
      ...(model.assumptions ?? []),
      ...(enriched.additionalAssumptions ?? []),
    ];

    await db
      .update(architectureModels)
      .set({ assumptions: allAssumptions })
      .where(eq(architectureModels.sessionId, sessionId));

    return {
      enrichedAssumptions: allAssumptions,
      dataflowRefinements: enriched.dataflowRefinements ?? [],
      designDeltas: enriched.designDeltas ?? [],
    };
  },
});
