import { z } from "zod";

export const CreateProjectSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  systemOverview: z.string().max(4000).optional(),
  dataClassification: z.string().optional(),
  hostingEnv: z.string().optional(),
  userTypes: z.array(z.string()).max(20).optional(),
  topDependencies: z.array(z.object({ name: z.string(), criticality: z.string() })).max(20).optional(),
});

export const CreateSessionSchema = z.object({
  name: z.string().min(1),
});

export const AnalyzeSessionSchema = z.object({
  document: z.string().optional(),
  mermaid: z.string().optional(),
  context: z.object({
    existingControls: z.array(z.string()).optional(),
    accessMatrix: z.array(z.object({ role: z.string(), resource: z.string(), permission: z.string() })).max(50).optional(),
    userStories: z.array(z.string()).max(30).optional(),
    dependencies: z.array(z.object({ name: z.string(), direction: z.string() })).optional(),
  }).optional(),
});

export type CreateProjectInput = z.infer<typeof CreateProjectSchema>;
export type CreateSessionInput = z.infer<typeof CreateSessionSchema>;
export type AnalyzeSessionInput = z.infer<typeof AnalyzeSessionSchema>;
