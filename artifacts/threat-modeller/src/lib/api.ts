const BASE = "/api";

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`);
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return res.json();
}

async function post<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return res.json();
}

async function patch<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return res.json();
}

async function del(path: string): Promise<void> {
  const res = await fetch(`${BASE}${path}`, { method: "DELETE" });
  if (!res.ok) throw new Error(`${res.status}`);
}

export const api = { get, post, patch, del };

export type Project = {
  id: string; name: string; description?: string; archivedAt?: string; createdAt: string;
};

export type Session = {
  id: string; projectId: string; name: string; status: string; pipelineStep?: string; createdAt: string;
};

export type AttackPath = {
  id: string; sessionId: string; scenario: string; rapidsCategory: string;
  riskScore?: string; likelihood?: number; impact?: number;
  killChain: any[]; ruleEngineTriggered: boolean; llmAugmented: boolean;
  markedAddressed: boolean; inapplicable: boolean; inapplicableRationale?: string; strideTags?: string[];
};
