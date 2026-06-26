FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@latest --activate
WORKDIR /app

# Install dependencies (all packages needed for the api-server workspace)
COPY pnpm-workspace.yaml package.json ./
COPY lib/db/package.json lib/db/
COPY lib/report-contracts/package.json lib/report-contracts/
COPY lib/embeddings/package.json lib/embeddings/
COPY lib/integrations-openai-ai-server/package.json lib/integrations-openai-ai-server/
COPY lib/replit-auth-web/package.json lib/replit-auth-web/
COPY lib/api-zod/package.json lib/api-zod/
COPY artifacts/api-server/package.json artifacts/api-server/

RUN pnpm install --frozen-lockfile --filter @workspace/api-server...

# Copy source
COPY lib/db/ lib/db/
COPY lib/report-contracts/ lib/report-contracts/
COPY lib/embeddings/ lib/embeddings/
COPY lib/integrations-openai-ai-server/ lib/integrations-openai-ai-server/
COPY lib/replit-auth-web/ lib/replit-auth-web/
COPY lib/api-zod/ lib/api-zod/
COPY artifacts/api-server/ artifacts/api-server/

WORKDIR /app/artifacts/api-server

EXPOSE 3001

ENV NODE_ENV=production

CMD ["node", "--loader", "tsx/esm", "src/server.ts"]
