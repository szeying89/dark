import type { Response } from "express";

// session_id → set of connected SSE response objects
export const sseClients = new Map<string, Set<Response>>();

export function sendSseEvent(
  sessionId: string,
  event: { stage: string; progress: number; message: string }
) {
  const clients = sseClients.get(sessionId);
  if (!clients?.size) return;
  const data = `data: ${JSON.stringify({ ...event, timestamp: new Date().toISOString() })}\n\n`;
  for (const client of clients) {
    try {
      client.write(data);
    } catch {
      clients.delete(client);
    }
  }
}

export function closeSseClients(sessionId: string) {
  const clients = sseClients.get(sessionId);
  if (!clients) return;
  for (const client of clients) {
    try {
      client.end();
    } catch { /* ignore */ }
  }
  sseClients.delete(sessionId);
}
