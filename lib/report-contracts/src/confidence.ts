import type { ConfidenceScorePayload } from "./types.js";

/**
 * Computes the deterministic confidence score (0–100) for a completed pipeline run.
 * No LLM call — pure arithmetic over pipeline output counts.
 *
 * Weights:
 *   30% rule coverage ratio
 *   25% entity anchor pass rate
 *   25% path shape validation
 *   20% control gap coverage
 */
export function computeConfidenceScore(params: {
  totalPaths: number;
  ruleEnginePaths: number;
  entityAnchoredPaths: number;
  validShapePaths: number;
  pathsWithGaps: number;
  openPathsWithControls: number;
}): ConfidenceScorePayload {
  const {
    totalPaths,
    ruleEnginePaths,
    entityAnchoredPaths,
    validShapePaths,
    pathsWithGaps,
    openPathsWithControls,
  } = params;

  const safe = (n: number, d: number) => (d === 0 ? 1 : n / d);

  const ruleCoverageRatio = safe(ruleEnginePaths, totalPaths);
  const entityAnchorPassRate = safe(entityAnchoredPaths, totalPaths);
  const pathShapeValidation = safe(validShapePaths, totalPaths);
  const controlGapCoverage = safe(openPathsWithControls, pathsWithGaps);

  const overall = Math.round(
    (ruleCoverageRatio * 0.3 +
      entityAnchorPassRate * 0.25 +
      pathShapeValidation * 0.25 +
      controlGapCoverage * 0.2) *
      100
  );

  return {
    overall,
    label: scoreLabel(overall),
    ruleCoverageRatio,
    entityAnchorPassRate,
    pathShapeValidation,
    controlGapCoverage,
  };
}

function scoreLabel(score: number): ConfidenceScorePayload["label"] {
  if (score >= 90) return "Very High";
  if (score >= 75) return "High";
  if (score >= 55) return "Medium";
  if (score >= 35) return "Low";
  return "Very Low";
}
