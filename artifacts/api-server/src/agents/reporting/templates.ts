import type { ReportAudience } from "@workspace/report-contracts";

export function renderReport(
  audience: ReportAudience,
  data: {
    sessionId: string;
    paths: any[];
    model: any;
    allGaps: any[];
    allMitigations: any[];
    confidence: any;
    validationFindings: string[];
    pivotNodes: string[];
    assumptions: string[];
    designDeltas: any[];
  }
): { markdown: string; html: string } {
  const { paths, allGaps, allMitigations, confidence, validationFindings, pivotNodes, assumptions } = data;

  const activePaths = paths.filter((p) => !p.inapplicable && !p.markedAddressed);
  const criticalPaths = activePaths.filter((p) => p.riskScore === "VH" || p.riskScore === "H");

  let markdown = "";

  if (audience === "executive") {
    markdown = renderExecutive({ activePaths, criticalPaths, allMitigations, confidence, assumptions });
  } else if (audience === "ciso") {
    markdown = renderCISO({ activePaths, criticalPaths, allGaps, allMitigations, confidence, validationFindings, pivotNodes });
  } else {
    markdown = renderTechnical({ paths, allGaps, allMitigations, confidence, validationFindings, pivotNodes, assumptions, data });
  }

  const html = markdownToHtml(markdown);
  return { markdown, html };
}

function renderExecutive(d: any): string {
  return `# Threat Assessment — Executive Summary

**Analysis Confidence:** ${d.confidence.overall}% (${d.confidence.label})

## Risk Overview

| Risk Level | Count |
|---|---|
| Very High / High | ${d.criticalPaths.length} |
| Total Active Threats | ${d.activePaths.length} |

## Top 3 Threats

${d.criticalPaths.slice(0, 3).map((p: any, i: number) => `${i + 1}. **${p.scenario}** — Risk: ${p.riskScore}`).join("\n")}

## Recommended Actions

${d.allMitigations.slice(0, 5).map((m: any) => `- ${m.title}`).join("\n")}

## Architectural Assumptions

${d.assumptions.slice(0, 5).map((a: string) => `- ${a}`).join("\n")}
`;
}

function renderCISO(d: any): string {
  const byRapids = groupBy(d.activePaths, "rapidsCategory");
  return `# Threat Assessment — CISO Report

**Confidence Score:** ${d.confidence.overall}% (${d.confidence.label})
- Rule Coverage: ${Math.round(d.confidence.ruleCoverageRatio * 100)}%
- Entity Anchor Pass Rate: ${Math.round(d.confidence.entityAnchorPassRate * 100)}%
- Path Shape Validation: ${Math.round(d.confidence.pathShapeValidation * 100)}%
- Control Gap Coverage: ${Math.round(d.confidence.controlGapCoverage * 100)}%

## RAPIDS Breakdown

${Object.entries(byRapids).map(([letter, paths]) => `### ${letter} — ${(paths as any[]).length} paths\n${(paths as any[]).map((p) => `- ${p.scenario} (${p.riskScore})`).join("\n")}`).join("\n\n")}

## Control Gaps (${d.allGaps.length})

${d.allGaps.slice(0, 20).map((g: any) => `- ${g.description}\n  Missing: ${(g.missingControls ?? []).join(", ")}`).join("\n")}

## Pivot Nodes

${d.pivotNodes.length ? d.pivotNodes.map((n: string) => `- **${n}** — appears in 3+ kill chains`).join("\n") : "_No pivot nodes identified_"}

## Validation Findings

${d.validationFindings.map((f: string) => `- ⚠ ${f}`).join("\n") || "_No findings_"}
`;
}

function renderTechnical(d: any): string {
  return `# Threat Assessment — Technical Report

**Confidence Score:** ${d.data.confidence.overall}% (${d.data.confidence.label})

## Architecture Model

- Components: ${d.data.model?.components?.length ?? 0}
- Dataflows: ${d.data.model?.dataflows?.length ?? 0}
- Trust Boundaries: ${d.data.model?.trustBoundaries?.length ?? 0}

\`\`\`mermaid
${d.data.model?.mermaidSource ?? ""}
\`\`\`

## All Attack Paths (${d.paths.length})

${d.paths.map((p: any) => `### ${p.scenario}
- RAPIDS: ${p.rapidsCategory} | Risk: ${p.riskScore ?? "N/A"} | Rule: ${p.ruleEngineTriggered} | LLM: ${p.llmAugmented}
${p.inapplicable ? `**Inapplicable:** ${p.inapplicableRationale}` : `**Kill chain (${p.killChain?.length ?? 0} steps):**\n${p.killChain?.map((s: any) => `  ${s.stepNumber}. [${s.techniqueId}] ${s.technique} (${s.tactic}): ${s.description}`).join("\n") ?? ""}`}
`).join("\n")}

## Assumptions

${d.assumptions.map((a: string) => `- ${a}`).join("\n") || "_None documented_"}

## Validation Findings

${d.validationFindings.map((f: string) => `- ⚠ ${f}`).join("\n") || "_No findings_"}

## Design Deltas

${d.designDeltas.map((d: any) => `- [${d.severity?.toUpperCase()}] ${d.description}`).join("\n") || "_No deltas identified_"}
`;
}

function markdownToHtml(md: string): string {
  // Simple conversion — production would use a proper Markdown parser
  return `<html><body><pre>${md.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</pre></body></html>`;
}

function groupBy<T>(arr: T[], key: keyof T): Record<string, T[]> {
  return arr.reduce((acc, item) => {
    const k = String(item[key]);
    if (!acc[k]) acc[k] = [];
    acc[k].push(item);
    return acc;
  }, {} as Record<string, T[]>);
}
