# syntax=docker/dockerfile:1

# ============================================================
# NexPulse Frontend — Multi-Stage Production Dockerfile
# ============================================================
# Stage 1 builds the Vite React/TypeScript SPA.
# Stage 2 serves static assets via unprivileged non-root Nginx on port 8080
# and proxies /api/* and /health/* to the internal API container.
# ============================================================

FROM node:20-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY index.html tsconfig.json vite.config.ts ./
COPY src ./src

# Relative path default lets the same immutable image work across dev, staging, and prod
ARG VITE_API_URL=/api/monitors
ENV VITE_API_URL=${VITE_API_URL}

RUN npm run build

# ── Runtime Stage (non-root nginx user, port 8080) ───────────
FROM nginxinc/nginx-unprivileged:1.27-alpine AS runtime
LABEL org.opencontainers.image.title="nexpulse-frontend" \
      org.opencontainers.image.description="NexPulse React SPA served via unprivileged Nginx"

COPY --chown=nginx:nginx nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build --chown=nginx:nginx /app/dist /usr/share/nginx/html

EXPOSE 8080

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/nginx-health >/dev/null 2>&1 || exit 1
