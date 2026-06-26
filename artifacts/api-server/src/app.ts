import express from "express";
import cors from "cors";
import { projectsRouter } from "./routes/projects.js";
import { sessionsRouter } from "./routes/sessions.js";
import { adminRouter } from "./routes/admin.js";

export function createApp() {
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: "10mb" }));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "intel-driven-threat-modelling" });
  });

  app.use("/api/projects", projectsRouter);
  app.use("/api/sessions", sessionsRouter);
  app.use("/api/admin", adminRouter);

  return app;
}
