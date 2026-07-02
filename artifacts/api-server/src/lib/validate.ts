import { z } from "zod";
import type { Request, Response, NextFunction } from "express";

/** Express middleware factory: validate req.body against a Zod schema (strict). */
export function validateBody(schema: z.ZodTypeAny) {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      res.status(400).json({
        error: "Invalid request body",
        details: result.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`),
      });
      return;
    }
    req.body = result.data;
    next();
  };
}

export const uuidParam = z.string().uuid();

/** 404 if :id is not a UUID — avoids junk hitting the DB layer. */
export function requireUuidParam(param = "id") {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!uuidParam.safeParse(req.params[param]).success) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    next();
  };
}

const boundedString = (max: number) => z.string().max(max);

export const projectBodySchema = z
  .object({
    name: boundedString(200),
    description: boundedString(4000).optional(),
    systemOverview: boundedString(20000).optional(),
    dataClassification: boundedString(200).optional(),
    hostingEnv: boundedString(200).optional(),
    userTypes: z.array(boundedString(200)).max(50).optional(),
    topDependencies: z.array(boundedString(200)).max(50).optional(),
  })
  .strict();

export const projectPatchSchema = projectBodySchema.partial().strict();

export const sessionCreateSchema = z
  .object({ name: boundedString(200).default("Untitled session") })
  .strict();

export const analyzeBodySchema = z
  .object({
    document: boundedString(500_000).optional(),
    mermaid: boundedString(200_000).optional(),
    context: z
      .object({
        existingControls: z.array(boundedString(500)).max(200).optional(),
        impactTier: z.number().int().min(1).max(4).optional(),
      })
      .catchall(z.unknown())
      .optional(),
  })
  .strict()
  .refine((b) => b.document || b.mermaid, { message: "document or mermaid is required" });
