import type { Request, Response, NextFunction } from "express";
import { timingSafeEqual } from "crypto";

/**
 * Bearer-token auth middleware.
 *
 * Modes:
 * - API_TOKEN set              → require a matching Bearer token (constant-time compare).
 * - REQUIRE_AUTH=true, no token → fail closed: reject everything (misconfiguration
 *                                 must not silently open the API).
 * - neither set                → dev mode: allow all (local development only).
 */
export function authMiddleware(req: Request, res: Response, next: NextFunction) {
  const apiToken = process.env.API_TOKEN;
  const requireAuth = process.env.REQUIRE_AUTH === "true";

  if (!apiToken) {
    if (requireAuth) {
      res.status(503).json({ error: "Auth required but API_TOKEN is not configured" });
      return;
    }
    next(); // dev mode
    return;
  }

  const header = req.headers.authorization ?? "";
  const bearerToken = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (bearerToken && safeEqual(bearerToken, apiToken)) {
    next();
    return;
  }

  res.status(401).json({ error: "Unauthorized" });
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}
