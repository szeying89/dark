-- Enable pgvector extension
CREATE EXTENSION IF NOT EXISTS vector;

-- Projects
CREATE TABLE IF NOT EXISTS projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  system_overview TEXT,
  data_classification TEXT,
  hosting_env TEXT,
  user_types JSONB DEFAULT '[]',
  top_dependencies JSONB DEFAULT '[]',
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Sessions
CREATE TABLE IF NOT EXISTS sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  pipeline_step TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Architecture models
CREATE TABLE IF NOT EXISTS architecture_models (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL UNIQUE REFERENCES sessions(id) ON DELETE CASCADE,
  components JSONB DEFAULT '[]',
  dataflows JSONB DEFAULT '[]',
  trust_boundaries JSONB DEFAULT '[]',
  mermaid_source TEXT,
  assumptions JSONB DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Attack paths
CREATE TABLE IF NOT EXISTS attack_paths (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  ttp_id TEXT NOT NULL,
  kill_chain JSONB NOT NULL,
  scenario TEXT NOT NULL,
  entry_component_id TEXT,
  likelihood REAL,
  impact REAL,
  risk_score TEXT,
  rapids_category TEXT NOT NULL,
  group_key TEXT NOT NULL,
  marked_addressed BOOLEAN DEFAULT FALSE,
  rule_engine_triggered BOOLEAN DEFAULT FALSE,
  llm_augmented BOOLEAN DEFAULT FALSE,
  inapplicable BOOLEAN DEFAULT FALSE,
  inapplicable_rationale TEXT,
  stride_tags JSONB DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_attack_paths_session ON attack_paths(session_id);
CREATE INDEX IF NOT EXISTS idx_attack_paths_rapids ON attack_paths(session_id, rapids_category);

-- Control gaps
CREATE TABLE IF NOT EXISTS control_gaps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attack_path_id UUID NOT NULL REFERENCES attack_paths(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  existing_controls JSONB DEFAULT '[]',
  missing_controls JSONB DEFAULT '[]',
  missing_layers JSONB DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Mitigations
CREATE TABLE IF NOT EXISTS mitigations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  control_gap_id UUID NOT NULL REFERENCES control_gaps(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  mitre_mitigations JSONB DEFAULT '[]',
  priority_score REAL,
  resolved BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Pipeline steps ledger
CREATE TABLE IF NOT EXISTS pipeline_steps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  step_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  error TEXT
);

CREATE INDEX IF NOT EXISTS idx_pipeline_steps_session ON pipeline_steps(session_id);

-- Reports
CREATE TABLE IF NOT EXISTS reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  audience TEXT NOT NULL,
  markdown TEXT,
  html TEXT,
  pdf_gcs_path TEXT,
  confidence_score JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (session_id, audience)
);

-- MITRE techniques (pgvector RAG store)
CREATE TABLE IF NOT EXISTS mitre_techniques (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  technique_id TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  tactic TEXT NOT NULL,
  source TEXT NOT NULL,
  text TEXT NOT NULL,
  embedding vector(384),
  rapids_hint TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mitre_embedding ON mitre_techniques
  USING hnsw (embedding vector_cosine_ops);

-- Session uploads
CREATE TABLE IF NOT EXISTS session_uploads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  mime_type TEXT,
  gcs_path TEXT NOT NULL,
  size INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
