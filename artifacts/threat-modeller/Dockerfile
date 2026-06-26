FROM node:22-alpine AS builder
RUN corepack enable && corepack prepare pnpm@latest --activate
WORKDIR /app

COPY pnpm-workspace.yaml package.json ./
COPY artifacts/threat-modeller/package.json artifacts/threat-modeller/

RUN pnpm install --frozen-lockfile --filter @workspace/threat-modeller

COPY artifacts/threat-modeller/ artifacts/threat-modeller/

WORKDIR /app/artifacts/threat-modeller
RUN pnpm run build

# Production: serve built assets with nginx
FROM nginx:alpine
COPY --from=builder /app/artifacts/threat-modeller/dist /usr/share/nginx/html
COPY artifacts/threat-modeller/nginx-spa.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
