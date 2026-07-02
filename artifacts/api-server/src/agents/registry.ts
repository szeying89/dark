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

// NOTE: agent modules must NOT be imported here — ESM hoists imports above
// the const initializer, so agents would hit a TDZ on agentRegistry.
// Registration happens in ./loadAgents.ts instead.
