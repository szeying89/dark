import { agentRegistry } from "../registry.js";
import { getDb, attackPaths } from "@workspace/db";
import { eq, inArray } from "drizzle-orm";
import { deterministicChat } from "@workspace/integrations-openai-ai-server";

// Risk score tiers
const RISK_TIERS = [
  { label: "VH", min: 0.75 },
  { label: "H", min: 0.5 },
  { label: "M", min: 0.25 },
  { label: "L", min: 0.1 },
  { label: "VL", min: 0 },
];

function riskTier(score: number): string {
  return RISK_TIERS.find((t) => score >= t.min)?.label ?? "VL";
}

agentRegistry.register({
  name: "risk",
  dependsOn: ["threat"],
  outputs: ["riskScores"],
  handler: async (state) => {
    const { sessionId, attackPathIds, systemModel, sessionContext } = state as any;
    const db = getDb();

    const paths = await db.select().from(attackPaths).where(eq(attackPaths.sessionId, sessionId));
    const activePaths = paths.filter((p) => !p.inapplicable && !p.markedAddressed);

    // Score each path
    const scoredIds: string[] = [];
    for (const path of activePaths) {
      const prompt = `Attack path: ${path.scenario}
RAPIDS category: ${path.rapidsCategory}
Kill chain steps: ${path.killChain?.length ?? 0}
Context: ${JSON.stringify(sessionContext ?? {})}

Estimate likelihood (0.0–1.0) and impact (0.0–1.0) for this attack path.
Return JSON: { "likelihood": number, "impact": number }`;

      let likelihood = 0.5;
      let impact = 0.5;

      try {
        const raw = await deterministicChat(
          [
            { role: "system", content: "You are a risk analyst. Output only valid JSON." },
            { role: "user", content: prompt },
          ],
          { responseFormat: "json", maxTokens: 256 }
        );
        const parsed = JSON.parse(raw);
        likelihood = Math.min(1, Math.max(0, parsed.likelihood ?? 0.5));
        impact = Math.min(1, Math.max(0, parsed.impact ?? 0.5));
      } catch { /* use defaults */ }

      const composite = likelihood * impact;
      const riskScore = riskTier(composite);

      await db
        .update(attackPaths)
        .set({ likelihood, impact, riskScore })
        .where(eq(attackPaths.id, path.id));

      scoredIds.push(path.id);
    }

    return { riskScores: scoredIds };
  },
});
