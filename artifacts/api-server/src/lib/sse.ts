import type { Response } from "express";

// session_id → set of connected SSE response objects
export const sseClients = new Map<string, Set<Response>>();

// session_id → set of connected NDJSON stream response objects
export const ndjsonClients = new Map<string, Set<Response>>();

export type PipelineEvent = {
  stage: string;
  progress: number;
  message: string;
  timestamp?: string;
};

function withTimestamp(event: PipelineEvent): PipelineEvent {
  return { ...event, timestamp: new Date().toISOString() };
}

export function sendSseEvent(sessionId: string, event: PipelineEvent) {
  const clients = sseClients.get(sessionId);
  if (clients?.size) {
    const data = `data: ${JSON.stringify(withTimestamp(event))}\n\n`;
    for (const client of clients) {
      try {
        client.write(data);
      } catch {
        clients.delete(client);
      }
    }
  }

  const ndjson = ndjsonClients.get(sessionId);
  if (ndjson?.size) {
    const line = JSON.stringify(withTimestamp(event)) + "\n";
    for (const client of ndjson) {
      try {
        client.write(line);
      } catch {
        ndjson.delete(client);
      }
    }
  }
}

export function closeSseClients(sessionId: string) {
  const sseSet = sseClients.get(sessionId);
  if (sseSet) {
    for (const client of sseSet) {
      try { client.end(); } catch { /* ignore */ }
    }
    sseClients.delete(sessionId);
  }

  const ndjsonSet = ndjsonClients.get(sessionId);
  if (ndjsonSet) {
    for (const client of ndjsonSet) {
      try { client.end(); } catch { /* ignore */ }
    }
    ndjsonClients.delete(sessionId);
  }
}
