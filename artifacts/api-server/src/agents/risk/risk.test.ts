import { describe, it, expect } from "vitest";
import {
  loadFrameworks,
  mapPathToFrameworks,
  deriveImpactTier,
  computeControlCoverage,
} from "./frameworks.js";
import { buildHeatmap, band } from "./heatmap.js";
import type { KillChainStep } from "@workspace/db";

const step = (tactic: string, techniqueId = "T0000"): KillChainStep => ({
  stepNumber: 1,
  tactic,
  technique: "test",
  techniqueId,
  description: "",
  entityIds: [],
});

describe("frameworks", () => {
  it("loads CRI Profile with 318 statements across 7 functions", () => {
    const { cri } = loadFrameworks();
    expect(cri.statements).toHaveLength(318);
    expect(cri.functions).toHaveLength(7);
    expect(cri.impactTiers).toHaveLength(4);
  });

  it("loads MAS TRM with sections 3-15 and annexes", () => {
    const { mas } = loadFrameworks();
    const nums = mas.sections.map((s) => s.section);
    for (const n of ["3", "4", "9", "12", "15", "Annex A", "Annex B", "Annex C"]) {
      expect(nums).toContain(n);
    }
    expect(mas.impactFacets).toEqual(["financial", "operational", "legal", "reputational", "regulatory"]);
  });

  it("maps a credential-access path to Access Control + CRI PROTECT", () => {
    const { criStatements, masTrmSections } = mapPathToFrameworks({
      killChain: [step("credential-access"), step("impact")],
      rapidsCategory: "I",
      scenario: "Insider abuses privileged access to exfiltrate data",
    });
    expect(masTrmSections.some((s) => s.title.includes("Access Control"))).toBe(true);
    expect(criStatements.some((s) => s.function === "PROTECT")).toBe(true);
  });

  it("derives impact tier with default Tier 4", () => {
    expect(deriveImpactTier({}).tier).toBe(4);
    expect(deriveImpactTier({ impactTier: 1 }).weight).toBe(1.0);
    expect(deriveImpactTier(null).tier).toBe(4);
  });

  it("computes control coverage from existing controls", () => {
    const { criStatements } = mapPathToFrameworks({
      killChain: [step("credential-access")],
      rapidsCategory: "I",
      scenario: "credential theft",
    });
    expect(computeControlCoverage(criStatements, [])).toBe(0);
    const some = computeControlCoverage(criStatements, ["multi-factor authentication", "access management"]);
    expect(some).toBeGreaterThan(0);
    expect(some).toBeLessThanOrEqual(1);
  });
});

describe("heatmap", () => {
  it("bands boundary values correctly", () => {
    expect(band(0)).toBe("VL");
    expect(band(0.2)).toBe("L");
    expect(band(0.4)).toBe("M");
    expect(band(0.6)).toBe("H");
    expect(band(0.8)).toBe("VH");
    expect(band(1)).toBe("VH");
  });

  it("builds a 25-cell grid whose counts sum to path count", () => {
    const paths = [
      { id: "a", likelihood: 0.9, impact: 0.9, rapidsCategory: "R" },
      { id: "b", likelihood: 0.9, impact: 0.85, rapidsCategory: "R" },
      { id: "c", likelihood: 0.1, impact: 0.5, rapidsCategory: "P" },
    ];
    const hm = buildHeatmap(paths);
    expect(hm.cells).toHaveLength(25);
    expect(hm.cells.reduce((s, c) => s + c.count, 0)).toBe(3);
    expect(hm.totalPaths).toBe(3);
    const vhvh = hm.cells.find((c) => c.likelihoodBand === "VH" && c.impactBand === "VH")!;
    expect(vhvh.count).toBe(2);
    expect(vhvh.dominantRapids).toBe("R");
  });
});
