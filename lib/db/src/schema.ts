import {
  pgTable,
  text,
  timestamp,
  jsonb,
  boolean,
  real,
  integer,
  uuid,
  customType,
} from "drizzle-orm/pg-core";

// pgvector support
const vector = customType<{ data: number[]; driverData: string }>({
  dataType(config: any) {
    return `vector(${config?.dimensions ?? 384})`;
  },
  toDriver(value: number[]): string {
    return `[${value.join(",")}]`;
  },
  fromDriver(value: string): number[] {
    return value
      .slice(1, -1)
      .split(",")
      .map(Number);
  },
});

export const projects = pgTable("projects", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  description: text("description"),
  systemOverview: text("system_overview"),
  dataClassification: text("data_classification"),
  hostingEnv: text("hosting_env"),
  userTypes: jsonb("user_types").$type<string[]>().default([]),
  topDependencies: jsonb("top_dependencies")
    .$type<{ name: string; criticality: string }[]>()
    .default([]),
  archivedAt: timestamp("archived_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const sessions = pgTable("sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id")
    .references(() => projects.id, { onDelete: "cascade" })
    .notNull(),
  name: text("name").notNull(),
  status: text("status").notNull().default("pending"),
  pipelineStep: text("pipeline_step"),
  riskHeatmap: jsonb("risk_heatmap").$type<{
    bands: readonly string[];
    cells: {
      likelihoodBand: string;
      impactBand: string;
      count: number;
      pathIds: string[];
      dominantRapids: string | null;
    }[];
    totalPaths: number;
  }>(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const architectureModels = pgTable("architecture_models", {
  id: uuid("id").primaryKey().defaultRandom(),
  sessionId: uuid("session_id")
    .references(() => sessions.id, { onDelete: "cascade" })
    .notNull()
    .unique(),
  components: jsonb("components").$type<Component[]>().default([]),
  dataflows: jsonb("dataflows").$type<Dataflow[]>().default([]),
  trustBoundaries: jsonb("trust_boundaries").$type<TrustBoundary[]>().default([]),
  mermaidSource: text("mermaid_source"),
  assumptions: jsonb("assumptions").$type<string[]>().default([]),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const attackPaths = pgTable("attack_paths", {
  id: uuid("id").primaryKey().defaultRandom(),
  sessionId: uuid("session_id")
    .references(() => sessions.id, { onDelete: "cascade" })
    .notNull(),
  ttpId: text("ttp_id").notNull(),
  killChain: jsonb("kill_chain").$type<KillChainStep[]>().notNull(),
  scenario: text("scenario").notNull(),
  entryComponentId: text("entry_component_id"),
  likelihood: real("likelihood"),
  impact: real("impact"),
  riskScore: text("risk_score"),
  rapidsCategory: text("rapids_category").notNull(),
  groupKey: text("group_key").notNull(),
  markedAddressed: boolean("marked_addressed").default(false),
  ruleEngineTriggered: boolean("rule_engine_triggered").default(false),
  llmAugmented: boolean("llm_augmented").default(false),
  inapplicable: boolean("inapplicable").default(false),
  inapplicableRationale: text("inapplicable_rationale"),
  strideTags: jsonb("stride_tags").$type<string[]>().default([]),
  frameworkRefs: jsonb("framework_refs").$type<{
    criStatements: string[];
    masTrmSections: string[];
    impactTier: number;
    coverageRatio: number;
  }>(),
  impactFacets: jsonb("impact_facets").$type<Record<string, number>>(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const controlGaps = pgTable("control_gaps", {
  id: uuid("id").primaryKey().defaultRandom(),
  attackPathId: uuid("attack_path_id")
    .references(() => attackPaths.id, { onDelete: "cascade" })
    .notNull(),
  description: text("description").notNull(),
  existingControls: jsonb("existing_controls").$type<string[]>().default([]),
  missingControls: jsonb("missing_controls").$type<string[]>().default([]),
  missingLayers: jsonb("missing_layers").$type<string[]>().default([]),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const mitigations = pgTable("mitigations", {
  id: uuid("id").primaryKey().defaultRandom(),
  controlGapId: uuid("control_gap_id")
    .references(() => controlGaps.id, { onDelete: "cascade" })
    .notNull(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  mitreMitigations: jsonb("mitre_mitigations").$type<string[]>().default([]),
  priorityScore: real("priority_score"),
  resolved: boolean("resolved").default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const pipelineSteps = pgTable("pipeline_steps", {
  id: uuid("id").primaryKey().defaultRandom(),
  sessionId: uuid("session_id")
    .references(() => sessions.id, { onDelete: "cascade" })
    .notNull(),
  stepName: text("step_name").notNull(),
  status: text("status").notNull().default("pending"),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  error: text("error"),
});

export const reports = pgTable("reports", {
  id: uuid("id").primaryKey().defaultRandom(),
  sessionId: uuid("session_id")
    .references(() => sessions.id, { onDelete: "cascade" })
    .notNull(),
  audience: text("audience").notNull(),
  markdown: text("markdown"),
  html: text("html"),
  pdfGcsPath: text("pdf_gcs_path"),
  confidenceScore: jsonb("confidence_score").$type<ConfidenceScore>(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const mitreTechniques = pgTable("mitre_techniques", {
  id: uuid("id").primaryKey().defaultRandom(),
  techniqueId: text("technique_id").notNull().unique(),
  name: text("name").notNull(),
  tactic: text("tactic").notNull(),
  source: text("source").notNull(),
  text: text("text").notNull(),
  embedding: vector("embedding", { dimensions: 384 } as any),
  rapidsHint: text("rapids_hint"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const sessionUploads = pgTable("session_uploads", {
  id: uuid("id").primaryKey().defaultRandom(),
  sessionId: uuid("session_id")
    .references(() => sessions.id, { onDelete: "cascade" })
    .notNull(),
  fileName: text("file_name").notNull(),
  mimeType: text("mime_type"),
  gcsPath: text("gcs_path").notNull(),
  size: integer("size"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// ---- shared types ----

export interface Component {
  id: string;
  label: string;
  kind: "process" | "datastore" | "external_entity" | "actor" | "service";
  trustBoundaryId?: string;
  properties?: Record<string, unknown>;
  description?: string;
}

export interface Dataflow {
  id: string;
  sourceId: string;
  targetId: string;
  label: string;
  protocol?: string;
  encrypted?: boolean;
  authentication?: string;
  crossesTrustBoundary: boolean;
  carriesPii?: boolean;
}

export interface TrustBoundary {
  id: string;
  label: string;
  description?: string;
}

export interface KillChainStep {
  stepNumber: number;
  tactic: string;
  technique: string;
  techniqueId: string;
  description: string;
  entityIds: string[];
}

export interface ConfidenceScore {
  overall: number;
  label: "Very High" | "High" | "Medium" | "Low" | "Very Low";
  ruleCoverageRatio: number;
  entityAnchorPassRate: number;
  pathShapeValidation: number;
  controlGapCoverage: number;
}
