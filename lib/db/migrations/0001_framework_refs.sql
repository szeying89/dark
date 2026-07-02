-- Framework-grounded risk scoring (CRI Profile v2.2 + MAS TRM Jan 2021)
ALTER TABLE attack_paths ADD COLUMN IF NOT EXISTS framework_refs JSONB;
ALTER TABLE attack_paths ADD COLUMN IF NOT EXISTS impact_facets JSONB;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS risk_heatmap JSONB;
