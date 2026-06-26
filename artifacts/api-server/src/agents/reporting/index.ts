import { agentRegistry } from "../registry.js";
import { getDb, attackPaths, controlGaps, mitigations, reports, architectureModels } from "@workspace/db";
import { eq } from "drizzle-orm";
import { computeConfidenceScore } from "@workspace/report-contracts";
import type { ReportAudience } from "@workspace/report-contracts";
import { renderReport } from "./templates.js";

const AUDIENCES: ReportAudience[] = ["executive", "ciso", "technical"];

agentRegistry.register({
  name: "reporting",
  dependsOn: ["validation"],
  outputs: ["reportIds"],
  handler: async (state) => {
    const { sessionId, coverageStats, validationFindings, pivotNodes, enrichedAssumptions, designDeltas } = state as any;
    const db = getDb();

    const paths = await db.select().from(attackPaths).where(eq(attackPaths.sessionId, sessionId));
    const [model] = await db.select().from(architectureModels).where(eq(architectureModels.sessionId, sessionId));

    // Gather control gaps and mitigations
    const allGaps: any[] = [];
    const allMitigations: any[] = [];
    for (const path of paths) {
      const gaps = await db.select().from(controlGaps).where(eq(controlGaps.attackPathId, path.id));
      for (const gap of gaps) {
        allGaps.push(gap);
        const mits = await db.select().from(mitigations).where(eq(mitigations.controlGapId, gap.id));
        allMitigations.push(...mits);
      }
    }

    // Compute confidence score
    const stats = coverageStats ?? {
      totalPaths: paths.length,
      ruleEnginePaths: paths.filter((p) => p.ruleEngineTriggered).length,
      entityAnchoredPaths: paths.filter((p) => p.entryComponentId).length,
      validShapePaths: paths.filter((p) => (p.killChain?.length ?? 0) >= 2).length,
      openPaths: paths.filter((p) => !p.markedAddressed && !p.inapplicable).length,
    };

    const confidence = computeConfidenceScore({
      totalPaths: stats.totalPaths,
      ruleEnginePaths: stats.ruleEnginePaths,
      entityAnchoredPaths: stats.entityAnchoredPaths,
      validShapePaths: stats.validShapePaths,
      pathsWithGaps: allGaps.length,
      openPathsWithControls: allGaps.filter((g) => g.existingControls?.length > 0).length,
    });

    const reportData = {
      sessionId,
      paths,
      model,
      allGaps,
      allMitigations,
      confidence,
      validationFindings: validationFindings ?? [],
      pivotNodes: pivotNodes ?? [],
      assumptions: enrichedAssumptions ?? model?.assumptions ?? [],
      designDeltas: designDeltas ?? [],
    };

    // Generate all three reports in parallel
    const reportIds: string[] = [];
    await Promise.all(
      AUDIENCES.map(async (audience) => {
        const { markdown, html } = renderReport(audience, reportData);

        const existing = await db.select().from(reports).where(eq(reports.sessionId, sessionId));
        const existingForAudience = existing.find((r) => r.audience === audience);

        if (existingForAudience) {
          await db.update(reports).set({ markdown, html, confidenceScore: confidence, updatedAt: new Date() }).where(eq(reports.id, existingForAudience.id));
          reportIds.push(existingForAudience.id);
        } else {
          const [row] = await db.insert(reports).values({ sessionId, audience, markdown, html, confidenceScore: confidence }).returning({ id: reports.id });
          reportIds.push(row.id);
        }
      })
    );

    return { reportIds, confidence };
  },
});
