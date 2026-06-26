export type ReportAudience = "executive" | "ciso" | "technical";

export type RapidsCategory = "R" | "A" | "P" | "I" | "D" | "S";

export const RAPIDS_NAMES: Record<RapidsCategory, string> = {
  R: "Ransomware",
  A: "Application Vulnerability Exploitation",
  P: "Phishing",
  I: "Insider Threats",
  D: "Denial of Service",
  S: "Supply Chain Compromise",
};

export interface ReportPayload {
  sessionId: string;
  audience: ReportAudience;
  generatedAt: string;
  markdown: string;
  html: string;
  confidenceScore: ConfidenceScorePayload;
  decisionsPending: number;
}

export interface ConfidenceScorePayload {
  overall: number;
  label: "Very High" | "High" | "Medium" | "Low" | "Very Low";
  ruleCoverageRatio: number;
  entityAnchorPassRate: number;
  pathShapeValidation: number;
  controlGapCoverage: number;
}
