export interface AgentDescriptor {
  name: string;
  dependsOn: string[];
  outputs: string[];
  handler: (state: Record<string, unknown>) => Promise<Record<string, unknown>>;
}

class AgentRegistry {
  private agents: AgentDescriptor[] = [];

  register(descriptor: AgentDescriptor) {
    this.agents.push(descriptor);
  }

  getAll(): AgentDescriptor[] {
    return this.agents;
  }
}

export const agentRegistry = new AgentRegistry();

// Import all agents to trigger registration
import "./architect/index.js";
import "./threat/index.js";
import "./risk/index.js";
import "./mitigation/index.js";
import "./designEnrich/index.js";
import "./validation/index.js";
import "./reporting/index.js";
