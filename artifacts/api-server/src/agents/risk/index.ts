import { agentRegistry } from "../registry.js";
import { getDb, attackPaths, sessions } from "@workspace/db";
import { eq } from "drizzle-orm";
import { deterministicChat } from "@workspace/integrations-openai-ai-server";
import {
  mapPathToFrameworks,
  deriveImpactTier,
  computeControlCoverage,
  loadFrameworks,
  type FrameworkRefs,
} from "./frameworks.js";
import { buildHeatmap } from "./heatmap.js";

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

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

// MAS TRM emphasis: ransomware and supply-chain compromise carry an impact floor.
const RAPIDS_IMPACT_FLOOR: Record<string, number> = { R: 0.6, S: 0.6 };

agentRegistry.register({
  name: "risk",
  dependsOn: ["threat"],
  outputs: ["riskScores", "riskHeatmap"],
  handler: async (state) => {
    const { sessionId, sessionContext } = state as any;
    const db = getDb();
    const { mas } = loadFrameworks();

    const paths = await db.select().from(attackPaths).where(eq(attackPaths.sessionId, sessionId));
    const activePaths = paths.filter((p) => !p.inapplicable && !p.markedAddressed);

    const impactTier = deriveImpactTier(sessionContext);
    const existingControls: string[] = (sessionContext?.existingControls as string[]) ?? [];

    const scoredIds: string[] = [];
    const scored: { id: string; likelihood: number; impact: number; rapidsCategory: string }[] = [];

    for (const path of activePaths) {
      // Deterministic framework grounding (CRI Profile + MAS TRM)
      const { criStatements, masTrmSections } = mapPathToFrameworks({
        killChain: path.killChain ?? [],
        rapidsCategory: path.rapidsCategory,
        scenario: path.scenario,
      });
      const coverageRatio = computeControlCoverage(criStatements, existingControls);

      // LLM base estimates — likelihood plus the five MAS TRM §4.3.1 impact facets
      const prompt = `Attack path: ${path.scenario}
RAPIDS category: ${path.rapidsCategory}
Kill chain steps: ${path.killChain?.length ?? 0}
Relevant MAS TRM sections: ${masTrmSections.map((s) => `§${s.section} ${s.title}`).join("; ")}
Context: ${JSON.stringify(sessionContext ?? {})}

Estimate for a financial institution, each 0.0–1.0:
- likelihood of this attack path succeeding
- impact on each MAS TRM §4.3.1 facet: financial, operational, legal, reputational, regulatory
Return JSON: { "likelihood": number, "impactFacets": { "financial": n, "operational": n, "legal": n, "reputational": n, "regulatory": n } }`;

      let baseLikelihood = 0.5;
      const impactFacets: Record<string, number> = {
        financial: 0.5, operational: 0.5, legal: 0.5, reputational: 0.5, regulatory: 0.5,
      };

      try {
        const raw = await deterministicChat(
          [
            { role: "system", content: "You are a technology risk analyst applying the MAS TRM Guidelines. Output only valid JSON." },
            { role: "user", content: prompt },
          ],
          { responseFormat: "json", maxTokens: 384 }
        );
        const parsed = JSON.parse(raw);
        baseLikelihood = clamp01(parsed.likelihood ?? 0.5);
        for (const facet of mas.impactFacets) {
          impactFacets[facet] = clamp01(parsed.impactFacets?.[facet] ?? 0.5);
        }
      } catch { /* use defaults */ }

      // Likelihood (MAS TRM §4.3.2): base × control-coverage adjustment.
      // Full coverage of mapped PROTECT/DETECT statements shifts −0.2; none shifts +0.2.
      const coverageAdjustment = 0.2 - coverageRatio * 0.4;
      const likelihood = clamp01(baseLikelihood + coverageAdjustment);

      // Impact (MAS TRM §4.3.1): mean of five facets × CRI impact-tier weight,
      // floored by RAPIDS severity.
      const facetMean =
        mas.impactFacets.reduce((sum, f) => sum + (impactFacets[f] ?? 0.5), 0) / mas.impactFacets.length;
      const floor = RAPIDS_IMPACT_FLOOR[path.rapidsCategory] ?? 0;
      const impact = clamp01(Math.max(facetMean * impactTier.weight, floor));

      const composite = likelihood * impact;
      const riskScore = riskTier(composite);

      const frameworkRefs: FrameworkRefs = {
        criStatements: criStatements.map((s) => s.profileId),
        masTrmSections: masTrmSections.map((s) => `§${s.section} ${s.title}`),
        impactTier: impactTier.tier,
        coverageRatio: Math.round(coverageRatio * 100) / 100,
      };

      await db
        .update(attackPaths)
        .set({ likelihood, impact, riskScore, frameworkRefs, impactFacets })
        .where(eq(attackPaths.id, path.id));

      scoredIds.push(path.id);
      scored.push({ id: path.id, likelihood, impact, rapidsCategory: path.rapidsCategory });
    }

    // Risk heatmap (MAS TRM §4.5.3: highlight highest-exposure assets)
    const riskHeatmap = buildHeatmap(scored);
    await db.update(sessions).set({ riskHeatmap, updatedAt: new Date() }).where(eq(sessions.id, sessionId));

    return { riskScores: scoredIds, riskHeatmap };
  },
});
