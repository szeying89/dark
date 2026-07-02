import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { randomUUID } from "crypto";
import { authMiddleware } from "@workspace/replit-auth-web";
import { projectsRouter } from "./routes/projects.js";
import { sessionsRouter } from "./routes/sessions.js";
import { adminRouter } from "./routes/admin.js";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1); // behind nginx / ALB

  app.use(helmet({ contentSecurityPolicy: false })); // API only; CSP handled by frontend server

  // CORS: explicit allowlist via CORS_ORIGINS (comma-separated). Same-origin
  // deployments (nginx proxying /api) need no CORS at all; default deny.
  const origins = (process.env.CORS_ORIGINS ?? "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  app.use(
    cors({
      origin: origins.length ? origins : false,
      allowedHeaders: ["Content-Type", "Authorization"],
    })
  );

  app.use(express.json({ limit: "10mb" }));

  // Request IDs for audit logging
  app.use((req, res, next) => {
    const id = randomUUID();
    res.locals.requestId = id;
    res.setHeader("X-Request-Id", id);
    next();
  });

  // Global rate limit, plus a tight bucket for expensive endpoints
  app.use(
    rateLimit({
      windowMs: 60_000,
      limit: Number(process.env.RATE_LIMIT_PER_MINUTE ?? 300),
      standardHeaders: true,
      legacyHeaders: false,
    })
  );
  const expensiveLimiter = rateLimit({
    windowMs: 60_000,
    limit: Number(process.env.EXPENSIVE_RATE_LIMIT_PER_MINUTE ?? 10),
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use(
    ["/api/sessions/:id/analyze", "/api/sessions/:id/reassess", "/api/sessions/:id/upload", "/api/admin"],
    expensiveLimiter
  );

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "intel-driven-threat-modelling" });
  });

  // All API routes require auth (dev mode: no API_TOKEN and REQUIRE_AUTH unset)
  app.use("/api", authMiddleware);

  app.use("/api/projects", projectsRouter);
  app.use("/api/sessions", sessionsRouter);
  app.use("/api/admin", adminRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  // Central error handler: log details, return generic message
  app.use((err: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error(`[${res.locals.requestId}] ${req.method} ${req.path}:`, err);
    if (res.headersSent) return;
    const status = (err as any)?.statusCode ?? (err as any)?.status ?? 500;
    res.status(typeof status === "number" && status >= 400 && status < 600 ? status : 500).json({
      error: status < 500 && (err as any)?.expose ? String((err as any).message) : "Internal server error",
      requestId: res.locals.requestId,
    });
  });

  return app;
}
