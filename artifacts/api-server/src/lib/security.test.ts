import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { safeExtension } from "./storage.js";
import { analyzeBodySchema, projectBodySchema } from "./validate.js";
import { tryAcquirePipelineSlot, releasePipelineSlot, pipelineSlotsInUse } from "./pipelineGuard.js";

describe("safeExtension", () => {
  it("accepts allowlisted extensions", () => {
    expect(safeExtension("diagram.mmd")).toBe("mmd");
    expect(safeExtension("REPORT.PDF")).toBe("pdf");
  });

  it("rejects traversal and disallowed extensions", () => {
    expect(() => safeExtension("evil.a/../../etc/passwd")).toThrow();
    expect(() => safeExtension("shell.sh")).toThrow();
    expect(() => safeExtension("binary.exe")).toThrow();
    expect(() => safeExtension("noext")).toThrow();
    expect(safeExtension("x.p df")).toBe("pdf"); // non-alphanumerics stripped before allowlist check
  });
});

describe("analyzeBodySchema", () => {
  it("requires document or mermaid", () => {
    expect(analyzeBodySchema.safeParse({}).success).toBe(false);
    expect(analyzeBodySchema.safeParse({ mermaid: "flowchart TB" }).success).toBe(true);
  });

  it("rejects unknown top-level fields and bad impact tiers", () => {
    expect(analyzeBodySchema.safeParse({ mermaid: "x", extra: 1 }).success).toBe(false);
    expect(analyzeBodySchema.safeParse({ mermaid: "x", context: { impactTier: 9 } }).success).toBe(false);
    expect(analyzeBodySchema.safeParse({ mermaid: "x", context: { impactTier: 2 } }).success).toBe(true);
  });
});

describe("projectBodySchema", () => {
  it("enforces required name and strict fields", () => {
    expect(projectBodySchema.safeParse({}).success).toBe(false);
    expect(projectBodySchema.safeParse({ name: "p", isAdmin: true }).success).toBe(false);
    expect(projectBodySchema.safeParse({ name: "p" }).success).toBe(true);
  });
});

describe("pipeline guard", () => {
  beforeEach(() => { while (pipelineSlotsInUse() > 0) releasePipelineSlot(); });
  afterEach(() => { while (pipelineSlotsInUse() > 0) releasePipelineSlot(); });

  it("caps concurrent pipelines at MAX_CONCURRENT_PIPELINES (default 2)", () => {
    expect(tryAcquirePipelineSlot()).toBe(true);
    expect(tryAcquirePipelineSlot()).toBe(true);
    expect(tryAcquirePipelineSlot()).toBe(false);
    releasePipelineSlot();
    expect(tryAcquirePipelineSlot()).toBe(true);
  });
});
