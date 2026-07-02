# Intel-driven AI Threat Modeling

An automated threat-modelling platform built on Adam Shostack's four-question framework. Upload a system design (prose, Mermaid diagram, or files), and a 7-agent pipeline produces a complete threat model: a data-flow diagram, MITRE ATT&CK-grounded attack paths, control gaps, mitigations, framework-grounded risk scores, a risk heatmap, a deterministic confidence score, and reports for three audiences.

The LLM (OpenAI at `temperature=0`) **augments** a deterministic rule pack — it does not replace it. Every attack path is grounded in retrieved MITRE technique chunks (pgvector RAG), every inapplicable threat carries an explicit rationale, and every assumption is audited.

## The four questions

| # | Question | Answered by |
|---|---|---|
| 1 | What are we working on? | Architect agent → components, dataflows, trust boundaries (DFD) |
| 2 | What can go wrong? | Threat agent → rule pass + RAPIDS generator + other-threats pass |
| 3 | What are we going to do about it? | Risk + Mitigation + Design-Enrich agents |
| 4 | Did we do a good job? | Validation + Reporting agents → invariants, confidence score, reports |

## RAPIDS taxonomy

Threats are categorised across six letters, each guaranteed coverage per analysis:

**R**ansomware · **A**pplication vulnerability exploitation · **P**hishing · **I**nsider threats · **D**enial of service · **S**upply chain compromise

## The 7-agent pipeline

```
Architect ─► Threat ─► Risk ─► Mitigation ──┐
                          └──► Design-Enrich ┤
                                             ▼
                                        Validation ─► Reporting
```

The orchestrator (`artifacts/api-server/src/orchestrator/runPipeline.ts`) walks the DAG in dependency waves, runs each wave in parallel, records every step in the `pipeline_steps` ledger, and streams progress to the UI over SSE.

- **Architect** — extracts the system model from prose/Mermaid via LLM tool-use.
- **Threat** — three passes: deterministic rule pack (`rules/v1/`, hot-reloadable), RAPIDS × pgvector RAG generator, and an architecture-specific "other threats" sweep. Every path is entity-anchored (step 0 originates at a DFD entity via `isEntity()`) and shape-validated (initial-access → impact).
- **Risk** — framework-grounded scoring (see below) and the 5×5 risk heatmap.
- **Mitigation** — control gaps and MITRE-mapped mitigation recommendations.
- **Design-Enrich** — assumption refinements and dataflow deltas.
- **Validation** — invariant checks: all six RAPIDS letters covered, coverage critic, pivot-node detection (components in ≥3 kill chains).
- **Reporting** — Executive / CISO / Technical reports plus the deterministic confidence score.

## Framework-grounded risk scoring

Risk scoring follows **MAS Technology Risk Management Guidelines (Jan 2021) §4.3** and the **CRI Profile v2.2**, both committed as extracted JSON under `artifacts/api-server/rules/frameworks/` (source files and reproducible extractor scripts included):

- **Likelihood** (§4.3.2) — LLM base estimate adjusted ±0.2 by deterministic control coverage: the path's kill-chain tactics map to CRI PROTECT/DETECT diagnostic statements (318 statements, 7 functions), checked against the session's declared existing controls.
- **Impact** (§4.3.1) — mean of five facets (financial, operational, legal, reputational, regulatory) weighted by the institution's CRI Impact Tier (1 National → 4 Localized, selected in the Upload tab), floored at 0.6 for Ransomware and Supply-Chain paths.
- Every path persists `framework_refs`: CRI statement IDs, MAS TRM section citations, impact tier, and coverage ratio.
- The **risk heatmap** (5×5 likelihood × impact grid, MAS TRM §4.5.3) is stored per session, served by `GET /api/sessions/:id/risk-heatmap`, rendered in the UI (CISO report view and Controls tab), and embedded in the CISO report.

The confidence score (0–100, no LLM) weighs rule coverage 30%, entity-anchor pass rate 25%, path-shape validation 25%, and control-gap coverage 20%.

## Monorepo layout

```
artifacts/
  api-server/        Express v5 API, agent pipeline, rule pack, framework data
  threat-modeller/   React 19 + Vite + Tailwind UI (6-tab session workspace)
  mockup-sandbox/    Dev-only component preview
lib/
  db/                Drizzle schema + SQL migrations (applied on boot), isEntity()
  embeddings/        Xenova/bge-small-en-v1.5 local embeddings (384-dim)
  report-contracts/  Group keys, confidence score, report shapes
  mcp-server/        MCP stdio server (7 tools)
  replit-auth-web/   Bearer-token auth middleware
  ...
scripts/             MITRE ingest, CRI/MAS TRM extractors, EC2 bootstrap
test-harness/        TravelEase sample architecture for E2E runs
```

## Quick start (local)

Prereqs: Node 22+, pnpm, PostgreSQL 16 with the `pgvector` extension (or Docker).

```bash
pnpm install
cp .env.example .env          # set DATABASE_URL and OPENAI_API_KEY

# Option A: bundled Postgres
docker compose up -d db

# Ingest MITRE ATT&CK techniques into pgvector (one-time)
pnpm --filter @workspace/scripts exec tsx ../scripts/ingest-mitre.ts

# API (applies migrations on boot) and UI
cd artifacts/api-server && pnpm dev      # :3001
cd artifacts/threat-modeller && pnpm dev # :3000
```

Run tests: `cd artifacts/api-server && pnpm test`

## Deployment (Docker / EC2)

```bash
# Full stack locally
docker compose up -d --build

# EC2 (Amazon Linux 2023 / Ubuntu 22.04) — installs Docker, env template,
# self-signed TLS placeholder, and a systemd unit
sudo REPO_URL=<your-fork> bash scripts/ec2-setup.sh
# then edit /etc/threat-modeller/env and: systemctl start threat-modeller
```

- `docker-compose.ec2.yml` — production override (RDS `DATABASE_URL`, no bundled Postgres, log rotation).
- `nginx.conf` — TLS reverse proxy with SSE support (`proxy_buffering off`) and a `/health` endpoint for ALB target groups.
- File storage: S3 when `AWS_S3_BUCKET` is set (IAM role or keys), local disk otherwise.

## Security posture

- Bearer-token auth on all `/api` routes (constant-time compare; fail-closed when `REQUIRE_AUTH=true`). Dev mode with nothing configured allows local use.
- `helmet`, CORS allowlist (`CORS_ORIGINS`, default same-origin only), global + expensive-endpoint rate limits, request IDs, generic error responses.
- Strict Zod validation on every request body; UUID guards on path params.
- Upload hardening: extension allowlist, path-containment under `UPLOAD_DIR`, RFC 5987 `Content-Disposition`, disk-based temp files.
- Pipeline abuse guards: one run per session (409), global concurrency semaphore (`MAX_CONCURRENT_PIPELINES`, 429 when full).

## API surface (selected)

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/projects` / `/api/projects/:id/sessions` | Create project / session |
| `POST` | `/api/sessions/:id/upload` | Upload design files |
| `POST` | `/api/sessions/:id/analyze` | Run the 7-agent pipeline |
| `GET`  | `/api/sessions/:id/status` | SSE pipeline progress |
| `GET`  | `/api/sessions/:id/architecture` | System model / DFD |
| `GET`  | `/api/sessions/:id/attack-paths` | Attack paths (RAPIDS-filterable) |
| `GET`  | `/api/sessions/:id/risk-heatmap` | 5×5 heatmap + framework summary |
| `GET`  | `/api/sessions/:id/report?audience=` | executive · ciso · technical |
| `GET`  | `/api/sessions/:id/export/:format` | json · markdown · threats.json · attack-paths.json · risk-register.csv |
| `POST` | `/api/sessions/:id/reassess` | Wipe outputs, re-run pipeline |
| `POST` | `/api/admin/rules/reload` | Hot-reload rule pack + framework data |

## MCP server

`lib/mcp-server` exposes the platform to Claude Code or any MCP client over stdio — tools: `list_sessions`, `get_threat_model`, `get_attack_paths`, `get_risk_register`, `get_mitre_navigator_layer`, `get_confidence_score`, `get_report`. Configure via `.mcp.json` with `ATTACKCANVAS_BASE_URL` / `ATTACKCANVAS_API_TOKEN`.

## Rule pack

Analyst-editable Markdown files with YAML frontmatter under `artifacts/api-server/rules/v1/` (`rapids/` seeds per RAPIDS letter, `misconfig/` archetypes such as debug exposure and default credentials). Edit a file, `POST /api/admin/rules/reload`, and the next run picks it up — no restart.

## Key environment variables

See `.env.example` for the full list: `DATABASE_URL`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `API_TOKEN`, `REQUIRE_AUTH`, `CORS_ORIGINS`, `AWS_S3_BUCKET`, `AWS_REGION`, `MAX_CONCURRENT_PIPELINES`, rate-limit settings.
