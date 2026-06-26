import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";

const BASE_URL = process.env.ATTACKCANVAS_BASE_URL ?? "http://localhost:3001";
const API_TOKEN = process.env.ATTACKCANVAS_API_TOKEN;

async function apiGet(path: string): Promise<unknown> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (API_TOKEN) headers["Authorization"] = `Bearer ${API_TOKEN}`;
  const res = await fetch(`${BASE_URL}${path}`, { headers });
  if (!res.ok) throw new Error(`API error ${res.status}: ${await res.text()}`);
  return res.json();
}

const tools = [
  {
    name: "list_sessions",
    description: "List threat modelling sessions with their analysis status",
    inputSchema: {
      type: "object",
      properties: {
        projectId: { type: "string", description: "Optional: filter by project ID" },
      },
    },
  },
  {
    name: "get_threat_model",
    description: "Retrieve the structured threat-model.md for a session",
    inputSchema: {
      type: "object",
      properties: {
        sessionId: { type: "string", description: "Session ID" },
      },
      required: ["sessionId"],
    },
  },
  {
    name: "get_attack_paths",
    description: "Get structured attack paths JSON for a session",
    inputSchema: {
      type: "object",
      properties: {
        sessionId: { type: "string", description: "Session ID" },
        rapids: { type: "string", description: "Filter by RAPIDS letter (R/A/P/I/D/S)" },
      },
      required: ["sessionId"],
    },
  },
  {
    name: "get_risk_register",
    description: "Get the risk register CSV for a session",
    inputSchema: {
      type: "object",
      properties: {
        sessionId: { type: "string", description: "Session ID" },
      },
      required: ["sessionId"],
    },
  },
  {
    name: "get_mitre_navigator_layer",
    description: "Get the MITRE ATT&CK Navigator layer JSON for a session",
    inputSchema: {
      type: "object",
      properties: {
        sessionId: { type: "string", description: "Session ID" },
      },
      required: ["sessionId"],
    },
  },
  {
    name: "get_confidence_score",
    description: "Get the confidence score with breakdown for a session",
    inputSchema: {
      type: "object",
      properties: {
        sessionId: { type: "string", description: "Session ID" },
      },
      required: ["sessionId"],
    },
  },
  {
    name: "get_report",
    description: "Get the full report payload for a session",
    inputSchema: {
      type: "object",
      properties: {
        sessionId: { type: "string", description: "Session ID" },
        audience: { type: "string", enum: ["executive", "ciso", "technical"], description: "Report audience" },
      },
      required: ["sessionId"],
    },
  },
];

const server = new Server(
  { name: "intel-driven-threat-modelling", version: "1.0.0" },
  { capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    switch (name) {
      case "list_sessions": {
        const sessions = await apiGet(args?.projectId ? `/api/projects/${args.projectId}/sessions` : "/api/sessions");
        return { content: [{ type: "text", text: JSON.stringify(sessions, null, 2) }] };
      }
      case "get_threat_model": {
        const report = await apiGet(`/api/sessions/${args!.sessionId}/export/threat-model.md`);
        return { content: [{ type: "text", text: String(report) }] };
      }
      case "get_attack_paths": {
        const qs = args?.rapids ? `?rapids=${args.rapids}` : "";
        const data = await apiGet(`/api/sessions/${args!.sessionId}/attack-paths${qs}`);
        return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
      }
      case "get_risk_register": {
        const csv = await apiGet(`/api/sessions/${args!.sessionId}/export/risk-register.csv`);
        return { content: [{ type: "text", text: String(csv) }] };
      }
      case "get_mitre_navigator_layer": {
        const layer = await apiGet(`/api/sessions/${args!.sessionId}/export/mitre-navigator`);
        return { content: [{ type: "text", text: JSON.stringify(layer, null, 2) }] };
      }
      case "get_confidence_score": {
        const report = await apiGet(`/api/sessions/${args!.sessionId}/report?audience=technical`);
        const confidence = (report as any).confidenceScore;
        return { content: [{ type: "text", text: JSON.stringify(confidence, null, 2) }] };
      }
      case "get_report": {
        const audience = args?.audience ?? "technical";
        const data = await apiGet(`/api/sessions/${args!.sessionId}/report?audience=${audience}`);
        return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
      }
      default:
        return { content: [{ type: "text", text: `Unknown tool: ${name}` }], isError: true };
    }
  } catch (err) {
    return { content: [{ type: "text", text: `Error: ${String(err)}` }], isError: true };
  }
});

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Intel-driven AI Threat Modelling MCP server running");
}

main().catch(console.error);
