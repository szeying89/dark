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
import { sseClients } from "../lib/sse.js";
import multer from "multer";
import { storeFile, storageBackend, ALLOWED_EXTENSIONS, safeExtension } from "../lib/storage.js";
import { validateBody, requireUuidParam, analyzeBodySchema } from "../lib/validate.js";
import { tryAcquirePipelineSlot, releasePipelineSlot } from "../lib/pipelineGuard.js";
import { sessionUploads } from "@workspace/db";

// Disk-based temp storage: bounds memory use regardless of upload volume.
// Files are read once for persistence, then unlinked.
const upload = multer({
  dest: process.env.UPLOAD_TMP_DIR ?? "/tmp/threat-modelling-multer",
  limits: { fileSize: 50 * 1024 * 1024, files: 10 },
});

export const sessionsRouter = Router();

sessionsRouter.get("/:id", requireUuidParam(), async (req, res) => {
  const db = getDb();
  const [row] = await db.select().from(sessions).where(eq(sessions.id, req.params.id));
  if (!row) { res.status(404).json({ error: "Not found" }); return; }
  res.json(row);
});

// SSE pipeline status stream
sessionsRouter.get("/:id/status", requireUuidParam(), (req, res) => {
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

// Upload files for a session
sessionsRouter.post("/:id/upload", requireUuidParam(), upload.array("files", 10), async (req, res) => {
  const files = req.files as Express.Multer.File[];
  if (!files?.length) { res.status(400).json({ error: "No files provided" }); return; }

  const cleanup = async () => {
    const { unlink } = await import("fs/promises");
    await Promise.allSettled(files.map((f) => unlink(f.path)));
  };

  try {
    // Validate all extensions before storing anything (all-or-nothing)
    for (const file of files) {
      try { safeExtension(file.originalname); }
      catch { res.status(400).json({ error: `File type not allowed: ${file.originalname}. Allowed: ${[...ALLOWED_EXTENSIONS].join(", ")}` }); return; }
    }

    const db = getDb();
    const backend = storageBackend();
    const stored = [];
    const { readFile } = await import("fs/promises");

    for (const file of files) {
      const buffer = await readFile(file.path);
      const { path: storedPath } = await storeFile(buffer, file.originalname, `sessions/${req.params.id}`);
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
  } finally {
    await cleanup();
  }
});

// Trigger full analysis pipeline
sessionsRouter.post("/:id/analyze", requireUuidParam(), validateBody(analyzeBodySchema), async (req, res) => {
  const db = getDb();
  const [session] = await db.select().from(sessions).where(eq(sessions.id, req.params.id));
  if (!session) { res.status(404).json({ error: "Session not found" }); return; }
  if (session.status === "running") { res.status(409).json({ error: "Analysis already running for this session" }); return; }
  if (!tryAcquirePipelineSlot()) { res.status(429).json({ error: "Pipeline capacity reached — try again shortly" }); return; }

  const { document: inputDocument, mermaid, context: sessionContext } = req.body;

  // Kick off pipeline in background
  runPipeline({
    sessionId: session.id,
    inputDocument: inputDocument ?? mermaid ?? "",
    mermaidSource: mermaid,
    sessionContext: sessionContext ?? {},
  })
    .catch((err) => console.error("Pipeline error:", err))
    .finally(releasePipelineSlot);

  res.json({ sessionId: session.id, status: "running" });
});

// Re-assess: wipe outputs and re-run
sessionsRouter.post("/:id/reassess", requireUuidParam(), validateBody(analyzeBodySchema), async (req, res) => {
  const db = getDb();
  const [session] = await db.select().from(sessions).where(eq(sessions.id, req.params.id));
  if (!session) { res.status(404).json({ error: "Session not found" }); return; }
  if (session.status === "running") { res.status(409).json({ error: "Analysis already running for this session" }); return; }
  if (!tryAcquirePipelineSlot()) { res.status(429).json({ error: "Pipeline capacity reached — try again shortly" }); return; }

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
  })
    .catch((err) => console.error("Re-assess error:", err))
    .finally(releasePipelineSlot);

  res.json({ sessionId: session.id, status: "running" });
});

// Architecture model
sessionsRouter.get("/:id/architecture", requireUuidParam(), async (req, res) => {
  const db = getDb();
  const [model] = await db.select().from(architectureModels).where(eq(architectureModels.sessionId, req.params.id));
  if (!model) { res.status(404).json({ error: "Architecture model not yet generated" }); return; }
  res.json(model);
});

// Attack paths
sessionsRouter.get("/:id/attack-paths", requireUuidParam(), async (req, res) => {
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

// Risk heatmap (5×5 likelihood × impact grid, MAS TRM §4.5.3)
sessionsRouter.get("/:id/risk-heatmap", requireUuidParam(), async (req, res) => {
  const db = getDb();
  const [session] = await db.select().from(sessions).where(eq(sessions.id, req.params.id));
  if (!session) { res.status(404).json({ error: "Session not found" }); return; }
  if (!session.riskHeatmap) { res.status(404).json({ error: "Risk heatmap not yet generated" }); return; }

  // Framework summary: MAS TRM sections most implicated and top uncovered CRI statements
  const paths = await db.select().from(attackPaths).where(eq(attackPaths.sessionId, req.params.id));
  const sectionCounts = new Map<string, number>();
  const criCounts = new Map<string, number>();
  let tier: number | null = null;
  for (const p of paths) {
    const refs = p.frameworkRefs;
    if (!refs) continue;
    tier ??= refs.impactTier;
    for (const s of refs.masTrmSections) sectionCounts.set(s, (sectionCounts.get(s) ?? 0) + 1);
    if (refs.coverageRatio < 0.5) {
      for (const c of refs.criStatements) criCounts.set(c, (criCounts.get(c) ?? 0) + 1);
    }
  }
  const topN = (m: Map<string, number>, n: number) =>
    [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([ref, count]) => ({ ref, count }));

  res.json({
    heatmap: session.riskHeatmap,
    frameworkSummary: {
      impactTier: tier,
      topMasTrmSections: topN(sectionCounts, 10),
      topUncoveredCriStatements: topN(criCounts, 10),
    },
  });
});

// Control gaps and mitigations
sessionsRouter.get("/:id/controls", requireUuidParam(), async (req, res) => {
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
sessionsRouter.get("/:id/report", requireUuidParam(), async (req, res) => {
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
sessionsRouter.get("/:id/export/:format", requireUuidParam(), async (req, res) => {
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
    default:
      res.status(400).json({ error: `Unknown format: ${format}` });
  }
});

// Pipeline steps
sessionsRouter.get("/:id/pipeline-steps", requireUuidParam(), async (req, res) => {
  const db = getDb();
  const steps = await db.select().from(pipelineSteps).where(eq(pipelineSteps.sessionId, req.params.id));
  res.json(steps);
});
