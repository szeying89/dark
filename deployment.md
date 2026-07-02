# Deployment Guide — Amazon EC2

This document describes deploying **Intel-driven AI Threat Modeling** to Amazon EC2 with Docker Compose, an optional RDS PostgreSQL database, and S3 file storage.

## Architecture

```
Internet ──► [nginx :443]  (TLS, security headers, rate limiting at edge)
                 │
                 ├── /api/*  ──► api-server container (:3001, Express + agent pipeline)
                 │                    │
                 │                    ├── PostgreSQL + pgvector (RDS or bundled container)
                 │                    ├── OpenAI API (egress HTTPS)
                 │                    └── S3 (uploads) — or local disk
                 │
                 └── /*      ──► threat-modeller container (:3000 → nginx-served React build)
```

## 1. Prerequisites

| Item | Recommendation |
|---|---|
| EC2 instance | `t3.large` minimum (2 vCPU / 8 GB). The embedding model and pipeline runs are memory-hungry; `t3.xlarge` for production. |
| OS | Amazon Linux 2023 or Ubuntu 22.04 LTS |
| Storage | 30 GB gp3 (Docker images + model cache + local uploads) |
| Database | RDS PostgreSQL 16 with the `pgvector` extension, **or** the bundled Postgres container for evaluation |
| Object storage | S3 bucket for uploads (recommended) — local disk works for single-node setups |
| Egress | HTTPS to `api.openai.com`, GitHub (MITRE STIX bundles), and Hugging Face (first-run embedding model download) |

### Security group

| Port | Source | Purpose |
|---|---|---|
| 443 | your users / ALB | HTTPS |
| 80 | your users / ALB | HTTP → HTTPS redirect |
| 22 | your admin CIDR only | SSH |

Do **not** expose 3000/3001/5432 publicly — they are reached only through nginx on the instance (or your ALB target group).

### IAM instance role (recommended over access keys)

Attach a role to the instance with least-privilege S3 access:

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Action": ["s3:PutObject", "s3:GetObject"],
    "Resource": "arn:aws:s3:::YOUR_BUCKET/*"
  }]
}
```

With an instance role, leave `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` unset — the SDK resolves credentials automatically.

## 2. Provision the database

**RDS (production):**

1. Create a PostgreSQL 16 instance in the same VPC; allow inbound 5432 from the EC2 instance's security group only.
2. Enable pgvector once: `CREATE EXTENSION vector;` (RDS supports it natively; the app's migrations also attempt `CREATE EXTENSION IF NOT EXISTS vector` on boot).
3. Note the endpoint for `DATABASE_URL`.

**Bundled container (evaluation):** skip this section — `docker-compose.yml` ships a `pgvector/pgvector:pg16` service.

## 3. Bootstrap the instance

```bash
sudo REPO_URL=https://github.com/YOUR_ORG/YOUR_REPO.git bash -c \
  "$(curl -fsSL https://raw.githubusercontent.com/YOUR_ORG/YOUR_REPO/main/scripts/ec2-setup.sh)"
# or clone first and run: sudo REPO_URL=... bash scripts/ec2-setup.sh
```

The script installs Docker + Compose, clones the repo to `/opt/threat-modeller`, writes an env template to `/etc/threat-modeller/env`, generates a self-signed TLS placeholder in `/etc/nginx/ssl/`, and registers a `threat-modeller` systemd unit.

## 4. Configure

Edit `/etc/threat-modeller/env`:

```ini
# Database — RDS endpoint (or leave compose default for the bundled container)
DATABASE_URL=postgres://threat:STRONG_PASSWORD@your-db.xxxx.ap-southeast-1.rds.amazonaws.com:5432/threatmodel

# OpenAI
OPENAI_API_KEY=sk-...
OPENAI_MODEL=gpt-5.4

# Storage
AWS_S3_BUCKET=your-bucket
AWS_REGION=ap-southeast-1

# Auth — REQUIRED for any internet-facing deployment
API_TOKEN=$(openssl rand -hex 32)
REQUIRE_AUTH=true

# Perimeter
CORS_ORIGINS=            # empty = same-origin only (correct behind nginx)
RATE_LIMIT_PER_MINUTE=300
EXPENSIVE_RATE_LIMIT_PER_MINUTE=10
MAX_CONCURRENT_PIPELINES=2

PORT=3001
NODE_ENV=production
```

Notes:

- `REQUIRE_AUTH=true` with no `API_TOKEN` fails **closed** (all requests rejected) — set both.
- The browser UI does not attach the bearer token itself; for user-facing deployments terminate authentication at nginx or an ALB (OIDC/Cognito, basic auth, IP allowlist) and reserve `API_TOKEN` for API/MCP clients.

## 5. TLS

Replace the self-signed placeholder with real certificates:

```bash
# Ubuntu
sudo apt install -y certbot
sudo certbot certonly --standalone -d your-domain.example.com
sudo ln -sf /etc/letsencrypt/live/your-domain.example.com/fullchain.pem /etc/nginx/ssl/cert.pem
sudo ln -sf /etc/letsencrypt/live/your-domain.example.com/privkey.pem  /etc/nginx/ssl/key.pem
```

If you front the instance with an ALB instead, terminate TLS at the ALB, target port 80, and use `/health` as the target-group health check.

## 6. Start

```bash
sudo systemctl start threat-modeller       # runs docker compose -f docker-compose.yml -f docker-compose.ec2.yml up -d --build
sudo systemctl status threat-modeller
```

Or manually:

```bash
cd /opt/threat-modeller
docker compose -f docker-compose.yml -f docker-compose.ec2.yml up -d --build
```

Database migrations are applied automatically on API boot (`lib/db/migrations/*.sql`, in order, idempotent).

## 7. One-time data ingest

Load MITRE ATT&CK techniques into pgvector (required before the first analysis; also downloads the embedding model on first run):

```bash
docker compose exec api-server node --import tsx ../../scripts/ingest-mitre.ts
```

The CRI Profile and MAS TRM framework JSON used for risk scoring ship in the repo (`artifacts/api-server/rules/frameworks/`) — no ingest needed. Regenerate them with `scripts/extract-cri-profile.ts` / `scripts/extract-mas-trm.ts` only if the source documents change.

## 8. Verify

```bash
curl -s https://your-domain/health
# {"status":"ok","service":"intel-driven-threat-modelling"}

curl -s https://your-domain/api/projects            # → 401 (auth enforced)
curl -s -H "Authorization: Bearer $API_TOKEN" https://your-domain/api/projects   # → []
```

End-to-end smoke test: create a project and session, paste `test-harness/travelease.mmd` into the Upload tab, run **Analyse System**, and confirm the Attack Paths tab shows all six RAPIDS letters and the CISO report renders the risk heatmap.

## 9. Operations

| Task | Command |
|---|---|
| Logs | `docker compose logs -f api-server` (json-file, rotated 50 MB × 5) |
| Update | `git -C /opt/threat-modeller pull && sudo systemctl restart threat-modeller` |
| Hot-reload rules/frameworks | `curl -X POST -H "Authorization: Bearer $API_TOKEN" https://your-domain/api/admin/rules/reload` |
| DB backup | RDS automated snapshots; or `pg_dump` for the bundled container |
| Rotate API token | update `/etc/threat-modeller/env`, `systemctl restart threat-modeller` |

## 10. Troubleshooting

| Symptom | Likely cause |
|---|---|
| `503 Auth required but API_TOKEN is not configured` | `REQUIRE_AUTH=true` without `API_TOKEN` — the API fails closed by design |
| SSE progress stalls behind a proxy | ensure `proxy_buffering off` (already set in `nginx.conf`); ALB idle timeout ≥ 300 s |
| `429 Pipeline capacity reached` | concurrent runs exceed `MAX_CONCURRENT_PIPELINES` — raise it or wait |
| First analysis very slow | one-time embedding-model download; pre-warm by running the MITRE ingest |
| `relation "mitre_techniques" is empty` / no LLM paths grounded | step 7 (MITRE ingest) not run |
| Upload rejected with file-type error | extension not on the allowlist (`drawio, pdf, md, txt, png, jpg, jpeg, svg, mmd, json, yaml, yml`) |
