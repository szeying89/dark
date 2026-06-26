export const RAPIDS_NAMES = {
  R: "Ransomware",
  A: "Application Vulnerability Exploitation",
  P: "Phishing",
  I: "Insider Threats",
  D: "Denial of Service",
  S: "Supply Chain Compromise",
} as const;

export type RapidsLetter = keyof typeof RAPIDS_NAMES;
export const RAPIDS_LETTERS = Object.keys(RAPIDS_NAMES) as RapidsLetter[];

// ATT&CK initial-access tactics that must start a valid kill chain
export const INITIAL_ACCESS_TACTICS = new Set([
  "initial-access",
  "reconnaissance",
  "resource-development",
]);

// ATT&CK terminal tactics (impact/exfiltration) that must end a valid kill chain
export const IMPACT_TACTICS = new Set([
  "impact",
  "exfiltration",
  "collection",
]);

// RAPIDS letter → ATT&CK tactic affinity (for RAG filtering)
export const RAPIDS_TACTIC_AFFINITY: Record<RapidsLetter, string[]> = {
  R: ["initial-access", "lateral-movement", "impact"],
  A: ["initial-access", "execution", "privilege-escalation", "defense-evasion"],
  P: ["initial-access", "credential-access", "collection"],
  I: ["collection", "exfiltration", "persistence"],
  D: ["impact"],
  S: ["initial-access", "persistence", "execution"],
};
