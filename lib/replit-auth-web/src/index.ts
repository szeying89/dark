import type { Request, Response, NextFunction } from "express";

export function authMiddleware(req: Request, res: Response, next: NextFunction) {
  // Replit auth: check X-Replit-User-Id header (set by Replit's auth proxy)
  const userId = req.headers["x-replit-user-id"] as string | undefined;
  const apiToken = process.env.API_TOKEN;

  // Allow if: Replit auth present, or API token matches, or no auth configured (dev mode)
  if (!apiToken && !process.env.REQUIRE_AUTH) {
    next();
    return;
  }

  const bearerToken = req.headers.authorization?.replace("Bearer ", "");
  if (apiToken && bearerToken === apiToken) { next(); return; }
  if (userId) { next(); return; }

  res.status(401).json({ error: "Unauthorized" });
}
