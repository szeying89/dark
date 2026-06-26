import { agentRegistry } from "../registry.js";
import { getDb, attackPaths, architectureModels } from "@workspace/db";
import { eq } from "drizzle-orm";
import { RAPIDS_LETTERS } from "../threat/rapids.js";

agentRegistry.register({
  name: "validation",
  dependsOn: ["mitigation", "design_enrich"],
  outputs: ["validationFindings"],
  handler: async (state) => {
    const { sessionId } = state as { sessionId: string };
    const db = getDb();

    const [model] = await db.select().from(architectureModels).where(eq(architectureModels.sessionId, sessionId));
    const paths = await db.select().from(attackPaths).where(eq(attackPaths.sessionId, sessionId));

    const findings: string[] = [];

    // 1. All RAPIDS categories must be covered (path or explicit inapplicable)
    for (const letter of RAPIDS_LETTERS) {
      const covered = paths.some((p) => p.rapidsCategory === letter);
      if (!covered) findings.push(`RAPIDS:${letter} has no coverage — add seed rules or mark inapplicable`);
    }

    // 2. Network-facing components must have ≥1 attack path
    const networkFacingComponents = model?.dataflows
      ?.filter((f) => f.crossesTrustBoundary)
      .flatMap((f) => [f.sourceId, f.targetId]) ?? [];

    const uniqueNetworkComponents = [...new Set(networkFacingComponents)];
    for (const compId of uniqueNetworkComponents) {
      const hasPaths = paths.some((p) => p.entryComponentId === compId || p.killChain?.some((s: any) => s.entityIds?.includes(compId)));
      if (!hasPaths) {
        const comp = model?.components?.find((c: any) => c.id === compId);
        findings.push(`Network-facing component "${comp?.label ?? compId}" has no attack paths`);
      }
    }

    // 3. Coverage critic: internal components not reached by any kill chain
    const allEntityIds = new Set(paths.flatMap((p) => p.killChain?.flatMap((s: any) => s.entityIds ?? []) ?? []));
    const internalComponents = model?.components?.filter((c: any) => !c.trustBoundaryId || c.kind === "process") ?? [];
    for (const comp of internalComponents) {
      if (!allEntityIds.has(comp.id)) {
        findings.push(`Coverage gap: "${comp.label}" not reached by any kill chain`);
      }
    }

    // 4. Pivot node detection: components in ≥3 kill chains
    const componentFrequency = new Map<string, number>();
    for (const path of paths) {
      const ids = new Set(path.killChain?.flatMap((s: any) => s.entityIds ?? []) ?? []);
      for (const id of ids) {
        componentFrequency.set(id, (componentFrequency.get(id) ?? 0) + 1);
      }
    }
    const pivotNodes = [...componentFrequency.entries()]
      .filter(([, count]) => count >= 3)
      .map(([id]) => {
        const comp = model?.components?.find((c: any) => c.id === id);
        return comp?.label ?? id;
      });

    // 5. Assumption audit
    const assumptions = model?.assumptions ?? [];
    if (assumptions.length === 0) findings.push("No architectural assumptions documented");

    return {
      validationFindings: findings,
      pivotNodes,
      coverageStats: {
        totalPaths: paths.length,
        openPaths: paths.filter((p) => !p.markedAddressed && !p.inapplicable).length,
        addressedPaths: paths.filter((p) => p.markedAddressed).length,
        inapplicablePaths: paths.filter((p) => p.inapplicable).length,
        ruleEnginePaths: paths.filter((p) => p.ruleEngineTriggered).length,
        entityAnchoredPaths: paths.filter((p) => p.entryComponentId).length,
        validShapePaths: paths.filter((p) => (p.killChain?.length ?? 0) >= 2).length,
      },
    };
  },
});
