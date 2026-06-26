import { agentRegistry } from "../registry.js";
import { getDb, attackPaths, controlGaps, mitigations } from "@workspace/db";
import { eq } from "drizzle-orm";
import { deterministicChat } from "@workspace/integrations-openai-ai-server";

// Zero-trust DIR layers
const DIR_LAYERS = ["Prevent", "Detect", "Isolate", "Respond"];

agentRegistry.register({
  name: "mitigation",
  dependsOn: ["risk"],
  outputs: ["controlGapIds"],
  handler: async (state) => {
    const { sessionId, sessionContext } = state as any;
    const db = getDb();

    const paths = await db.select().from(attackPaths).where(eq(attackPaths.sessionId, sessionId));
    const activePaths = paths.filter((p) => !p.inapplicable && !p.markedAddressed);

    const existingControls = (sessionContext?.existingControls as string[]) ?? [];
    const gapIds: string[] = [];

    for (const path of activePaths) {
      const prompt = `Attack path: ${path.scenario}
Risk score: ${path.riskScore} (likelihood ${path.likelihood}, impact ${path.impact})
Kill chain: ${JSON.stringify(path.killChain)}
Existing controls: ${existingControls.join(", ") || "none stated"}
Zero-trust DIR layers: ${DIR_LAYERS.join(", ")}

1. Identify control gaps: what controls are missing to block/detect this attack?
2. Which DIR layers (Prevent/Detect/Isolate/Respond) are missing?
3. Provide 1-3 concrete mitigation recommendations with MITRE mitigation IDs (M-prefix) where applicable.

Return JSON:
{
  "existingControls": [string],
  "missingControls": [string],
  "missingLayers": [string],
  "mitigations": [{ "title": string, "description": string, "mitreMitigations": [string], "priorityScore": number }]
}`;

      let gapData: any = null;
      try {
        const raw = await deterministicChat(
          [
            { role: "system", content: "You are a security controls expert. Output only valid JSON." },
            { role: "user", content: prompt },
          ],
          { responseFormat: "json", maxTokens: 2048 }
        );
        gapData = JSON.parse(raw);
      } catch { continue; }

      // Persist control gap
      const [gap] = await db
        .insert(controlGaps)
        .values({
          attackPathId: path.id,
          description: `Control gap for: ${path.scenario}`,
          existingControls: gapData.existingControls ?? existingControls,
          missingControls: gapData.missingControls ?? [],
          missingLayers: gapData.missingLayers ?? [],
        })
        .returning({ id: controlGaps.id });

      gapIds.push(gap.id);

      // Mark path addressed if no missing controls
      if ((gapData.missingControls ?? []).length === 0) {
        await db.update(attackPaths).set({ markedAddressed: true }).where(eq(attackPaths.id, path.id));
      }

      // Persist mitigations
      for (const m of gapData.mitigations ?? []) {
        await db.insert(mitigations).values({
          controlGapId: gap.id,
          title: m.title,
          description: m.description,
          mitreMitigations: m.mitreMitigations ?? [],
          priorityScore: m.priorityScore ?? 0.5,
        });
      }
    }

    return { controlGapIds: gapIds };
  },
});
