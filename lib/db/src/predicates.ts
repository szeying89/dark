import type { Component } from "./schema.js";

const ENTITY_KINDS: Set<Component["kind"]> = new Set([
  "external_entity",
  "actor",
]);

const ENTITY_LABEL_PATTERNS = [
  /browser/i,
  /user/i,
  /client/i,
  /identity.?provider/i,
  /idp/i,
  /third.?party/i,
  /vendor/i,
  /partner/i,
  /mobile.?app/i,
];

/**
 * Determines whether a DFD component is an "entity" — an external actor that
 * can serve as the entry point (step 0) of an attack path.
 *
 * Single source of truth for entity anchoring across agents and UI.
 */
export function isEntity(component: Component): boolean {
  if (ENTITY_KINDS.has(component.kind)) return true;
  if (component.label && ENTITY_LABEL_PATTERNS.some((p) => p.test(component.label))) return true;
  if (component.description && ENTITY_LABEL_PATTERNS.some((p) => p.test(component.description!))) return true;
  return false;
}
