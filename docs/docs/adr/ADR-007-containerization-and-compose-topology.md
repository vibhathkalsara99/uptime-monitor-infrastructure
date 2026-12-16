---
id: ADR-007-containerization-and-compose-topology
title: "ADR-007: Multi-Stage Containerization & Segmented Compose Topology"
sidebar_position: 8
---

# ADR-007: Multi-Stage Containerization & Segmented Compose Topology

## Status
Accepted (Phase 5)

## Context
Before Phase 5, Docker Compose only managed MongoDB and Mongo Express, requiring developers and future servers to install Node.js and orchestrate the API, monitoring worker, and frontend manually. To make NexPulse reproducible across development, staging, and single-host Linux production (Phase 8) while preparing for immutable ECR releases (Phase 9), each runtime component needs its own hardened container image and clearly separated development vs. production orchestration.

## Decision
1. **Multi-Stage, Multi-Target Backend Dockerfile (`backend/Dockerfile`):**
   - Builds TypeScript once (`tsconfig.build.json`, excluding tests) and installs production-only dependencies (`npm ci --omit=dev`).
   - Outputs two distinct minimal `node:20-alpine` images running as non-root `node` (`uid=1000`): `target: api` (`dist/server.js`) and `target: worker` (`dist/worker.js`).
2. **Environment-Agnostic Frontend Image (`frontend/Dockerfile` + `frontend/nginx.conf`):**
   - Compiles the React/Vite SPA with relative `VITE_API_URL=/api/monitors` and serves static files via `nginxinc/nginx-unprivileged:1.27-alpine` as non-root `nginx` (`uid=101`) on port `8080`.
   - Proxies `/api/*` and `/health/*` to `http://api:5000` using Docker's embedded DNS resolver (`127.0.0.11`), allowing the exact same built image to be promoted across environments without rebuilding.
3. **Zero-Port Worker Heartbeat Health Check (`worker.ts` + `scheduler.ts`):**
   - Rather than exposing an HTTP listener on the worker container or relying on a shallow process check (`pgrep`), the worker writes a timestamped heartbeat file (`/tmp/nexpulse-worker-heartbeat`) on startup and after each healthy scheduler tick with MongoDB, and removes it on graceful shutdown. Docker's `HEALTHCHECK` validates file freshness relative to `SCHEDULER_TICK_MS`.
4. **Separate Development (`docker-compose.yml`) and Production (`docker-compose.prod.yml`) Topologies:**
   - Development includes `mongo-express` and localhost bindings for convenient debugging.
   - Production excludes `mongo-express` and insecure defaults (fail-fast `${VAR:?...}`), uses immutable tagged images only (no `build:` blocks), enforces `read_only: true` + `cap_drop: [ALL]` + `no-new-privileges:true` + log rotation + resource limits, and segments traffic across three Docker networks: `nexpulse_data` (`internal: true` — isolating MongoDB with zero host ports and zero external routing), `nexpulse_edge` (`frontend` ↔ `api`), and `nexpulse_egress` (`worker` outbound probing).

## Consequences
- **Positive:** One-command full-stack local startup (`docker compose up --build`), small hardened non-root images (`~75 MB` frontend, `~215 MB` backend), strict separation of API and worker lifecycles, genuine health checks on all services, and production Compose ready for Phase 8 EC2 + host Nginx TLS deployment.
- **Trade-off:** Production requires managing an external `.env.production` file (or secret store in Phase 11) and pre-building/tagging versioned images rather than building directly on the host.

