import { Router } from "express";
import { getDb, projects, sessions } from "@workspace/db";
import { eq, isNull, isNotNull } from "drizzle-orm";
import { validateBody, requireUuidParam, projectBodySchema, projectPatchSchema, sessionCreateSchema } from "../lib/validate.js";

export const projectsRouter = Router();

projectsRouter.get("/", async (req, res) => {
  const db = getDb();
  const archived = req.query.archived === "true";
  const rows = await db
    .select()
    .from(projects)
    .where(archived ? isNotNull(projects.archivedAt) : isNull(projects.archivedAt))
    .orderBy(projects.createdAt);
  res.json(rows);
});

projectsRouter.post("/", validateBody(projectBodySchema), async (req, res) => {
  const db = getDb();
  const { name, description, systemOverview, dataClassification, hostingEnv, userTypes, topDependencies } = req.body;
  const [row] = await db
    .insert(projects)
    .values({ name, description, systemOverview, dataClassification, hostingEnv, userTypes, topDependencies })
    .returning();
  res.status(201).json(row);
});

projectsRouter.get("/:id", requireUuidParam(), async (req, res) => {
  const db = getDb();
  const [row] = await db.select().from(projects).where(eq(projects.id, req.params.id));
  if (!row) { res.status(404).json({ error: "Not found" }); return; }
  res.json(row);
});

projectsRouter.patch("/:id", requireUuidParam(), validateBody(projectPatchSchema), async (req, res) => {
  const db = getDb();
  const allowed = ["name", "description", "systemOverview", "dataClassification", "hostingEnv", "userTypes", "topDependencies"];
  const updates: Record<string, unknown> = {};
  for (const key of allowed) {
    if (key in req.body) updates[key] = req.body[key];
  }
  updates.updatedAt = new Date();
  const [row] = await db.update(projects).set(updates).where(eq(projects.id, req.params.id)).returning();
  if (!row) { res.status(404).json({ error: "Not found" }); return; }
  res.json(row);
});

projectsRouter.patch("/:id/archive", requireUuidParam(), async (req, res) => {
  const db = getDb();
  const [row] = await db
    .update(projects)
    .set({ archivedAt: new Date(), updatedAt: new Date() })
    .where(eq(projects.id, req.params.id))
    .returning();
  if (!row) { res.status(404).json({ error: "Not found" }); return; }
  res.json(row);
});

projectsRouter.patch("/:id/restore", requireUuidParam(), async (req, res) => {
  const db = getDb();
  const [row] = await db
    .update(projects)
    .set({ archivedAt: null, updatedAt: new Date() })
    .where(eq(projects.id, req.params.id))
    .returning();
  if (!row) { res.status(404).json({ error: "Not found" }); return; }
  res.json(row);
});

projectsRouter.delete("/:id", requireUuidParam(), async (req, res) => {
  const db = getDb();
  await db.delete(projects).where(eq(projects.id, req.params.id));
  res.status(204).end();
});

// Sessions under a project
projectsRouter.get("/:id/sessions", requireUuidParam(), async (req, res) => {
  const db = getDb();
  const rows = await db
    .select()
    .from(sessions)
    .where(eq(sessions.projectId, req.params.id))
    .orderBy(sessions.createdAt);
  res.json(rows);
});

projectsRouter.post("/:id/sessions", requireUuidParam(), validateBody(sessionCreateSchema), async (req, res) => {
  const db = getDb();
  const { name } = req.body;
  const [row] = await db
    .insert(sessions)
    .values({ projectId: req.params.id, name })
    .returning();
  res.status(201).json(row);
});
