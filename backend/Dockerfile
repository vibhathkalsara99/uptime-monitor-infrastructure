# syntax=docker/dockerfile:1

# ============================================================
# NexPulse Backend — Multi-Stage, Multi-Target Dockerfile
# ============================================================
# Produces two separate minimal, non-root production images:
#   - target "api"    → REST API server (dist/server.js)
#   - target "worker" → Monitoring scheduler & probe worker (dist/worker.js)
# ============================================================

FROM node:20-alpine AS base
WORKDIR /app

# ── 1. Install full dependencies for TypeScript build ────────
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci

# ── 2. Compile TypeScript (excludes tests via tsconfig.build) ─
FROM deps AS build
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

# ── 3. Install production-only dependencies ──────────────────
FROM base AS prod-deps
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# ── 4. Shared hardened non-root runtime base ─────────────────
FROM base AS runtime-base
ENV NODE_ENV=production
COPY --chown=node:node package.json ./
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
USER node

# ── 5a. API Server Image ─────────────────────────────────────
FROM runtime-base AS api
LABEL org.opencontainers.image.title="nexpulse-api" \
      org.opencontainers.image.description="NexPulse Express/TypeScript REST API"

EXPOSE 5000

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 5000) + '/health/ready').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "dist/server.js"]

# ── 5b. Monitoring Worker Image ──────────────────────────────
FROM runtime-base AS worker
LABEL org.opencontainers.image.title="nexpulse-worker" \
      org.opencontainers.image.description="NexPulse Monitoring Scheduler and HTTP Probe Worker"

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "const fs = require('node:fs'); const file = process.env.WORKER_HEARTBEAT_FILE || '/tmp/nexpulse-worker-heartbeat'; const s = fs.statSync(file); const maxAge = Math.max(Number(process.env.SCHEDULER_TICK_MS || 5000) * 3, 30000); process.exit(Date.now() - s.mtimeMs <= maxAge ? 0 : 1);"

CMD ["node", "dist/worker.js"]

