import { Router } from "express";
import {
  getDb,
  sessions,
  attackPaths,
  controlGaps,
  mitigations,
  reports,
  pipelineSteps,
  architectureModels,
} from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { runPipeline } from "../orchestrator/runPipeline.js";
import { sseClients, ndjsonClients } from "../lib/sse.js";
import multer from "multer";
import { storeFile, storageBackend } from "../lib/storage.js";
import { sessionUploads } from "@workspace/db";

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });

export const sessionsRouter = Router();

sessionsRouter.get("/:id", async (req, res) => {
  const db = getDb();
  const [row] = await db.select().from(sessions).where(eq(sessions.id, req.params.id));
  if (!row) { res.status(404).json({ error: "Not found" }); return; }
  res.json(row);
});

// SSE pipeline status stream
sessionsRouter.get("/:id/status", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const sessionId = req.params.id;
  if (!sseClients.has(sessionId)) sseClients.set(sessionId, new Set());
  sseClients.get(sessionId)!.add(res as any);

  req.on("close", () => {
    sseClients.get(sessionId)?.delete(res as any);
  });
});

// NDJSON pipeline stream — emits one JSON object per line, suitable for CLI piping
sessionsRouter.get("/:id/stream", (req, res) => {
  res.setHeader("Content-Type", "application/x-ndjson");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("Transfer-Encoding", "chunked");
  res.flushHeaders();

  const sessionId = req.params.id;
  if (!ndjsonClients.has(sessionId)) ndjsonClients.set(sessionId, new Set());
  ndjsonClients.get(sessionId)!.add(res as any);

  req.on("close", () => {
    ndjsonClients.get(sessionId)?.delete(res as any);
  });
});

// Upload files for a session
sessionsRouter.post("/:id/upload", upload.array("files", 10), async (req, res) => {
  const files = req.files as Express.Multer.File[];
  if (!files?.length) { res.status(400).json({ error: "No files provided" }); return; }

  const db = getDb();
  const backend = storageBackend();
  const stored = [];

  for (const file of files) {
    const { path: storedPath } = await storeFile(file.buffer, file.originalname, `sessions/${req.params.id}`);
    await db.insert(sessionUploads).values({
      sessionId: req.params.id,
      fileName: file.originalname,
      mimeType: file.mimetype,
      gcsPath: storedPath,   // column reused for S3 key or local path
      size: file.size,
    });
    stored.push({ name: file.originalname, size: file.size, mime: file.mimetype, path: storedPath, backend });
  }

  res.json({ uploaded: stored });
});

// Trigger full analysis pipeline
sessionsRouter.post("/:id/analyze", async (req, res) => {
  const db = getDb();
  const [session] = await db.select().from(sessions).where(eq(sessions.id, req.params.id));
  if (!session) { res.status(404).json({ error: "Session not found" }); return; }

  const { document: inputDocument, mermaid, context: sessionContext } = req.body;

  // Kick off pipeline in background
  runPipeline({
    sessionId: session.id,
    inputDocument: inputDocument ?? mermaid ?? "",
    mermaidSource: mermaid,
    sessionContext: sessionContext ?? {},
  }).catch((err) => console.error("Pipeline error:", err));

  res.json({ sessionId: session.id, status: "running" });
});

// Re-assess: wipe outputs and re-run
sessionsRouter.post("/:id/reassess", async (req, res) => {
  const db = getDb();
  const [session] = await db.select().from(sessions).where(eq(sessions.id, req.params.id));
  if (!session) { res.status(404).json({ error: "Session not found" }); return; }

  // Wipe analysis outputs
  const paths = await db.select({ id: attackPaths.id }).from(attackPaths).where(eq(attackPaths.sessionId, session.id));
  for (const path of paths) {
    const gaps = await db.select({ id: controlGaps.id }).from(controlGaps).where(eq(controlGaps.attackPathId, path.id));
    for (const gap of gaps) {
      await db.delete(mitigations).where(eq(mitigations.controlGapId, gap.id));
    }
    await db.delete(controlGaps).where(eq(controlGaps.attackPathId, path.id));
  }
  await db.delete(attackPaths).where(eq(attackPaths.sessionId, session.id));
  await db.delete(reports).where(eq(reports.sessionId, session.id));
  await db.delete(pipelineSteps).where(eq(pipelineSteps.sessionId, session.id));
  await db.update(sessions).set({ status: "pending", pipelineStep: null, updatedAt: new Date() }).where(eq(sessions.id, session.id));

  const { document: inputDocument, mermaid, context: sessionContext } = req.body;
  runPipeline({
    sessionId: session.id,
    inputDocument: inputDocument ?? mermaid ?? "",
    mermaidSource: mermaid,
    sessionContext: sessionContext ?? {},
  }).catch((err) => console.error("Re-assess error:", err));

  res.json({ sessionId: session.id, status: "running" });
});

// Architecture model
sessionsRouter.get("/:id/architecture", async (req, res) => {
  const db = getDb();
  const [model] = await db.select().from(architectureModels).where(eq(architectureModels.sessionId, req.params.id));
  if (!model) { res.status(404).json({ error: "Architecture model not yet generated" }); return; }
  res.json(model);
});

// Attack paths
sessionsRouter.get("/:id/attack-paths", async (req, res) => {
  const db = getDb();
  let query = db.select().from(attackPaths).where(eq(attackPaths.sessionId, req.params.id));
  const rows = await query;
  const filtered = rows.filter((r) => {
    if (req.query.rapids && r.rapidsCategory !== req.query.rapids) return false;
    if (req.query.addressed === "false" && r.markedAddressed) return false;
    return true;
  });
  res.json({
    attackPaths: filtered,
    ruleEngineCount: filtered.filter((r) => r.ruleEngineTriggered).length,
    llmCount: filtered.filter((r) => r.llmAugmented).length,
  });
});

// Control gaps and mitigations
sessionsRouter.get("/:id/controls", async (req, res) => {
  const db = getDb();
  const paths = await db.select({ id: attackPaths.id }).from(attackPaths).where(eq(attackPaths.sessionId, req.params.id));
  const result: { gap: typeof controlGaps.$inferSelect; mitigations: typeof mitigations.$inferSelect[] }[] = [];
  for (const path of paths) {
    const gaps = await db.select().from(controlGaps).where(eq(controlGaps.attackPathId, path.id));
    for (const gap of gaps) {
      const mits = await db.select().from(mitigations).where(eq(mitigations.controlGapId, gap.id));
      result.push({ gap, mitigations: mits });
    }
  }
  res.json(result);
});

// Report
sessionsRouter.get("/:id/report", async (req, res) => {
  const db = getDb();
  const audience = (req.query.audience as string) ?? "technical";
  const [report] = await db
    .select()
    .from(reports)
    .where(and(eq(reports.sessionId, req.params.id), eq(reports.audience, audience)));
  if (!report) { res.status(404).json({ error: "Report not yet generated" }); return; }
  res.json(report);
});

// Export
sessionsRouter.get("/:id/export/:format", async (req, res) => {
  const { id, format } = req.params;
  const db = getDb();

  const allReports = await db.select().from(reports).where(eq(reports.sessionId, id));
  const paths = await db.select().from(attackPaths).where(eq(attackPaths.sessionId, id));

  switch (format) {
    case "json": {
      res.setHeader("Content-Disposition", `attachment; filename="threat-model-${id}.json"`);
      res.json({ sessionId: id, attackPaths: paths, reports: allReports });
      break;
    }
    case "markdown": {
      const tech = allReports.find((r) => r.audience === "technical");
      res.setHeader("Content-Disposition", `attachment; filename="threat-model-${id}.md"`);
      res.type("text/markdown").send(tech?.markdown ?? "# No report generated yet");
      break;
    }
    case "threats.json": {
      res.setHeader("Content-Disposition", `attachment; filename="threats-${id}.json"`);
      res.json(paths);
      break;
    }
    case "attack-paths.json": {
      res.setHeader("Content-Disposition", `attachment; filename="attack-paths-${id}.json"`);
      res.json(paths.map((p) => ({ id: p.id, scenario: p.scenario, rapids: p.rapidsCategory, killChain: p.killChain, risk: p.riskScore })));
      break;
    }
    case "risk-register.csv": {
      const csv = [
        "id,scenario,rapids_category,likelihood,impact,risk_score",
        ...paths.map((p) => `"${p.id}","${p.scenario?.replace(/"/g, '""')}","${p.rapidsCategory}","${p.likelihood ?? ""}","${p.impact ?? ""}","${p.riskScore ?? ""}"`),
      ].join("\n");
      res.setHeader("Content-Disposition", `attachment; filename="risk-register-${id}.csv"`);
      res.type("text/csv").send(csv);
      break;
    }
    case "threat-model.md": {
      const tech = allReports.find((r) => r.audience === "technical");
      res.type("text/markdown").send(tech?.markdown ?? "# No report generated yet");
      break;
    }
    case "mitre-navigator": {
      const techniqueIds = [...new Set(
        paths.flatMap((p) => (p.killChain as { techniqueId?: string }[]).map((s) => s.techniqueId).filter(Boolean))
      )] as string[];
      const layer = {
        name: `Threat Model — ${id}`,
        versions: { attack: "14", navigator: "4.9", layer: "4.5" },
        domain: "enterprise-attack",
        description: `MITRE ATT&CK Navigator layer generated from threat model session ${id}`,
        techniques: techniqueIds.map((tid) => ({
          techniqueID: tid,
          tactic: "",
          color: "#ff6666",
          comment: paths
            .filter((p) => (p.killChain as { techniqueId?: string }[]).some((s) => s.techniqueId === tid))
            .map((p) => p.scenario)
            .join("; "),
          enabled: true,
          metadata: [],
          links: [],
          showSubtechniques: false,
        })),
        gradient: { colors: ["#ffffff", "#ff6666"], minValue: 0, maxValue: 1 },
        legendItems: [],
        metadata: [],
        links: [],
        showTacticRowBackground: false,
        tacticRowBackground: "#dddddd",
        selectTechniquesAcrossTactics: true,
        selectSubtechniquesWithParent: false,
        selectVisibleTechniques: false,
      };
      res.json(layer);
      break;
    }
    default:
      res.status(400).json({ error: `Unknown format: ${format}` });
  }
});

// Pipeline steps
sessionsRouter.get("/:id/pipeline-steps", async (req, res) => {
  const db = getDb();
  const steps = await db.select().from(pipelineSteps).where(eq(pipelineSteps.sessionId, req.params.id));
  res.json(steps);
});
