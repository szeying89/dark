#!/usr/bin/env bash
# EC2 bootstrap script for Intel-driven AI Threat Modeling
# Tested on Amazon Linux 2023 and Ubuntu 22.04 LTS
# Run as root (or via sudo)

set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/YOUR_ORG/dark.git}"
APP_DIR="/opt/threat-modeller"
ENV_FILE="/etc/threat-modeller/env"

# ── 1. System packages ──────────────────────────────────────────────────────
if command -v dnf &>/dev/null; then
  dnf install -y git docker
  systemctl enable --now docker
elif command -v apt-get &>/dev/null; then
  apt-get update -y
  apt-get install -y ca-certificates curl gnupg lsb-release git
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg \
    | gpg --dearmor -o /etc/apt/keyrings/docker.gpg
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] \
    https://download.docker.com/linux/ubuntu $(lsb_release -cs) stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -y
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
  systemctl enable --now docker
fi

# ── 2. Docker Compose plugin (standalone) ───────────────────────────────────
if ! docker compose version &>/dev/null 2>&1; then
  COMPOSE_VERSION=$(curl -s https://api.github.com/repos/docker/compose/releases/latest \
    | grep '"tag_name"' | cut -d'"' -f4)
  curl -SL "https://github.com/docker/compose/releases/download/${COMPOSE_VERSION}/docker-compose-linux-$(uname -m)" \
    -o /usr/local/lib/docker/cli-plugins/docker-compose
  chmod +x /usr/local/lib/docker/cli-plugins/docker-compose
fi

# ── 3. Clone / update repo ──────────────────────────────────────────────────
if [ -d "$APP_DIR/.git" ]; then
  git -C "$APP_DIR" pull
else
  git clone "$REPO_URL" "$APP_DIR"
fi

# ── 4. Env file ─────────────────────────────────────────────────────────────
mkdir -p "$(dirname "$ENV_FILE")"
if [ ! -f "$ENV_FILE" ]; then
  cat > "$ENV_FILE" <<'ENVEOF'
# ── Database (RDS) ──────────────────────────────────────────────────────────
DATABASE_URL=postgres://threat:CHANGEME@your-rds-endpoint.rds.amazonaws.com:5432/threatmodel

# ── OpenAI ──────────────────────────────────────────────────────────────────
OPENAI_API_KEY=sk-...
OPENAI_MODEL=gpt-5.4

# ── S3 storage ──────────────────────────────────────────────────────────────
# Leave AWS_S3_BUCKET empty to use local disk (not recommended for production)
AWS_S3_BUCKET=your-bucket-name
AWS_REGION=us-east-1
# Omit the keys below if the EC2 instance has an IAM role with S3 access
# AWS_ACCESS_KEY_ID=
# AWS_SECRET_ACCESS_KEY=

# ── Auth ────────────────────────────────────────────────────────────────────
API_TOKEN=change-me-to-a-random-secret
REQUIRE_AUTH=true

# ── MCP server ──────────────────────────────────────────────────────────────
ATTACKCANVAS_BASE_URL=https://your-domain.example.com
ATTACKCANVAS_API_TOKEN=same-as-API_TOKEN

# ── Server ──────────────────────────────────────────────────────────────────
PORT=3001
NODE_ENV=production
ENVEOF
  echo "⚠  Edit $ENV_FILE before starting the application."
fi

# ── 5. TLS certificates (self-signed placeholder) ──────────────────────────
CERT_DIR="/etc/nginx/ssl"
mkdir -p "$CERT_DIR"
if [ ! -f "$CERT_DIR/cert.pem" ]; then
  openssl req -x509 -nodes -days 365 -newkey rsa:2048 \
    -keyout "$CERT_DIR/key.pem" \
    -out "$CERT_DIR/cert.pem" \
    -subj "/CN=localhost"
  echo "⚠  Replace $CERT_DIR/{cert,key}.pem with real certificates (e.g. via certbot)."
fi

# ── 6. systemd service ──────────────────────────────────────────────────────
cat > /etc/systemd/system/threat-modeller.service <<SVCEOF
[Unit]
Description=Intel-driven AI Threat Modeling
After=docker.service
Requires=docker.service

[Service]
Type=oneshot
RemainAfterExit=yes
WorkingDirectory=${APP_DIR}
ExecStart=docker compose -f docker-compose.yml -f docker-compose.ec2.yml up -d --build
ExecStop=docker compose -f docker-compose.yml -f docker-compose.ec2.yml down
TimeoutStartSec=300

[Install]
WantedBy=multi-user.target
SVCEOF

systemctl daemon-reload
systemctl enable threat-modeller

echo ""
echo "✓ Setup complete."
echo "  1. Edit ${ENV_FILE} with your credentials."
echo "  2. Run: systemctl start threat-modeller"
echo "  3. Run migrations: docker exec threat-modeller-api-1 node --loader tsx/esm src/migrate.ts"
echo "  4. Ingest MITRE: docker exec threat-modeller-api-1 node --loader tsx/esm scripts/ingest-mitre.ts"
