// Side-effect module: importing this registers all agents with agentRegistry.
// Kept separate from registry.ts to avoid a circular-import TDZ (agents import
// agentRegistry; registry.ts must finish evaluating before they run).
import "./architect/index.js";
import "./threat/index.js";
import "./risk/index.js";
import "./mitigation/index.js";
import "./designEnrich/index.js";
import "./validation/index.js";
import "./reporting/index.js";
