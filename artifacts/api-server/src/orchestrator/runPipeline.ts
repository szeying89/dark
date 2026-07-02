import { getDb, sessions, pipelineSteps } from "@workspace/db";
import { eq } from "drizzle-orm";
import { sendSseEvent, closeSseClients } from "../lib/sse.js";
import { agentRegistry } from "../agents/registry.js";
import "../agents/loadAgents.js";

export interface PipelineInput {
  sessionId: string;
  inputDocument: string;
  mermaidSource?: string;
  sessionContext: Record<string, unknown>;
}

/**
 * Walks the agent DAG in dependency waves, running each wave in parallel.
 * Records every step in the pipeline_steps ledger.
 */
export async function runPipeline(input: PipelineInput): Promise<void> {
  const db = getDb();
  const { sessionId } = input;

  await db
    .update(sessions)
    .set({ status: "running", pipelineStep: "initializing", updatedAt: new Date() })
    .where(eq(sessions.id, sessionId));

  const agentState: Record<string, unknown> = {
    sessionId,
    inputDocument: input.inputDocument,
    mermaidSource: input.mermaidSource,
    sessionContext: input.sessionContext,
  };

  const agents = agentRegistry.getAll();
  const completed = new Set<string>();
  const failed = new Set<string>();

  // Topological wave execution
  const PIPELINE_STEPS = [
    "architect",
    "threat",
    "risk",
    "mitigation",
    "design_enrich",
    "validation",
    "reporting",
  ];
  const TOTAL = PIPELINE_STEPS.length;

  try {
    while (completed.size < agents.length) {
      // Find agents whose dependencies are all satisfied
      const wave = agents.filter(
        (a) =>
          !completed.has(a.name) &&
          !failed.has(a.name) &&
          a.dependsOn.every((dep) => completed.has(dep))
      );

      if (wave.length === 0) {
        // No progress possible
        if (completed.size + failed.size < agents.length) {
          throw new Error("DAG deadlock — circular dependency or missing agent");
        }
        break;
      }

      await Promise.all(
        wave.map(async (agent) => {
          const stepIndex = PIPELINE_STEPS.indexOf(agent.name);
          const progress = Math.round(((stepIndex + 0.5) / TOTAL) * 100);

          // Record step start
          const [step] = await db
            .insert(pipelineSteps)
            .values({ sessionId, stepName: agent.name, status: "running", startedAt: new Date() })
            .returning();

          await db
            .update(sessions)
            .set({ pipelineStep: agent.name, updatedAt: new Date() })
            .where(eq(sessions.id, sessionId));

          sendSseEvent(sessionId, { stage: agent.name, progress, message: `Running ${agent.name}` });

          try {
            const outputs = await agent.handler(agentState);
            Object.assign(agentState, outputs);

            await db
              .update(pipelineSteps)
              .set({ status: "completed", completedAt: new Date() })
              .where(eq(pipelineSteps.id, step.id));

            completed.add(agent.name);
            sendSseEvent(sessionId, {
              stage: agent.name,
              progress: Math.round(((stepIndex + 1) / TOTAL) * 100),
              message: `${agent.name} complete`,
            });
          } catch (err) {
            const error = String(err);
            await db
              .update(pipelineSteps)
              .set({ status: "failed", completedAt: new Date(), error })
              .where(eq(pipelineSteps.id, step.id));

            failed.add(agent.name);
            sendSseEvent(sessionId, { stage: agent.name, progress, message: `${agent.name} failed: ${error}` });
            throw err;
          }
        })
      );
    }

    await db
      .update(sessions)
      .set({ status: "complete", pipelineStep: "done", updatedAt: new Date() })
      .where(eq(sessions.id, sessionId));

    sendSseEvent(sessionId, { stage: "complete", progress: 100, message: "Analysis complete" });
  } catch (err) {
    await db
      .update(sessions)
      .set({ status: "error", updatedAt: new Date() })
      .where(eq(sessions.id, sessionId));

    sendSseEvent(sessionId, { stage: "error", progress: 0, message: String(err) });
  } finally {
    closeSseClients(sessionId);
  }
}
