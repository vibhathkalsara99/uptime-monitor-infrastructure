---
id: docker
title: Docker Guide
sidebar_position: 2
---

# 🐳 Docker Guide

NexPulse is containerized with separate, minimal, non-root production images for every application component and separate Docker Compose configurations for local development and production.

---

## Application Images

| Image | Build Context & Target | Base Runtime | Non-Root User | Exposed Port | Built-in `HEALTHCHECK` |
|---|---|---|---|---|---|
| **`nexpulse-api`** | `./backend` (`target: api`) | `node:20-alpine` | `node` (`uid=1000`) | `5000` | Node 20 `fetch` → `GET /health/ready` (verifies Express + MongoDB) |
| **`nexpulse-worker`** | `./backend` (`target: worker`) | `node:20-alpine` | `node` (`uid=1000`) | *(none)* | Checks `/tmp/nexpulse-worker-heartbeat` freshness relative to `SCHEDULER_TICK_MS` |
| **`nexpulse-frontend`** | `./frontend` (`target: runtime`) | `nginxinc/nginx-unprivileged:1.27-alpine` | `nginx` (`uid=101`) | `8080` | `wget` → `GET /nginx-health` |

### Key Design Highlights

- **Multi-stage builds:** TypeScript compilation (`tsconfig.build.json`, excluding tests) and Vite bundling run in disposable build stages. Final images contain only compiled output and production dependencies (`npm ci --omit=dev`).
- **Multi-target backend Dockerfile:** `backend/Dockerfile` shares dependency and compile cache layers while producing two completely separate runtime images (`api` and `worker`).
- **Environment-agnostic frontend artifact:** `frontend/Dockerfile` builds with `ARG VITE_API_URL=/api/monitors`. The embedded unprivileged Nginx (`frontend/nginx.conf`) serves static SPA assets and reverse-proxies `/api/*` and `/health/*` to `http://api:5000` using Docker's embedded DNS resolver (`127.0.0.11`). The exact same immutable frontend image works across local Docker, staging, and production without rebuilding.
- **Zero-port worker health check:** The monitoring worker exposes no listening sockets. After connecting to MongoDB and on every successful scheduler tick, `worker.ts` updates `/tmp/nexpulse-worker-heartbeat` (and removes it on graceful shutdown). If MongoDB drops or the scheduler stalls, the heartbeat goes stale and Docker marks the container `unhealthy`.
- **Container hardening:** Application containers run with `init: true`, `read_only: true` root filesystems + bounded `noexec,nosuid` `tmpfs` mounts, `cap_drop: [ALL]`, `no-new-privileges:true`, log rotation (`json-file`), restart policies, and CPU/memory limits.

---

## Development Environment (`docker-compose.yml`)

The root `docker-compose.yml` supports **both** one-command full-stack container development and database-only local Node.js development.

### Option A — Run the Full Stack in Docker (Recommended)

```bash
# Build images and start all 5 services (mongo, mongo-express, api, worker, frontend)
docker compose up -d --build

# Verify all containers are healthy
docker compose ps
```

| Service | Local URL | Notes |
|---|---|---|
| **NexPulse Dashboard (Frontend)** | `http://localhost:8080` | Unprivileged Nginx SPA + `/api/*` proxy |
| **Backend API** | `http://localhost:5000` | `/health/live`, `/health/ready`, `/api/monitors` |
| **Monitoring Worker** | *(no exposed port)* | Runs decoupled due-monitor scheduling & HTTP probes |
| **MongoDB 7.0** | `127.0.0.1:27017` | Persistent named volumes (`mongo_data`, `mongo_config`) |
| **Mongo Express (Dev UI)** | `http://localhost:8081` | Visual MongoDB browser (development only) |

### Option B — Database-Only Mode (for hot-reload local Node.js dev)

```bash
docker compose up -d mongo mongo-express
```

Then run `npm run dev`, `npm run dev:worker`, and `npm run dev` (frontend) directly on your host machine.

---

## Production Environment (`docker-compose.prod.yml`)

`docker-compose.prod.yml` is hardened for single-host Linux/EC2 deployments (Phase 8) and automated immutable releases (Phase 9).

### How Production Differs from Development

1. **No development tools:** `mongo-express` is completely excluded.
2. **No insecure defaults (fail-fast):** Required variables use `${VAR:?message}` syntax (`IMAGE_TAG`, `MONGO_ROOT_USER`, `MONGO_ROOT_PASSWORD`, `MONGO_DB`, `CORS_ORIGIN`). Compose refuses to start if any are omitted.
3. **Immutable pre-built images only:** No `build:` blocks — production pulls tagged registry artifacts (`${IMAGE_REGISTRY}/nexpulse-*:${IMAGE_TAG}`) rather than compiling source code on the server.
4. **Network segmentation:**
   - `nexpulse_data` (`internal: true`) — `mongo`, `api`, `worker`. MongoDB has **zero host ports** and **zero outbound internet routing**.
   - `nexpulse_edge` — `frontend` ↔ `api`. `frontend` binds strictly to `127.0.0.1:${FRONTEND_PORT:-8080}:8080` so external traffic must pass through the host Nginx TLS reverse proxy. `api` publishes zero host ports.
   - `nexpulse_egress` — `worker` outbound HTTP/HTTPS probing with zero inbound ports.
5. **Hard-pinned security posture:** `NODE_ENV=production` and `SSRF_ALLOW_PRIVATE_TARGETS="false"` are locked in Compose.

### Running Production Compose

```bash
# 1. Create a local .env.production from the template (NEVER commit .env.production)
cp .env.production.example .env.production
# Edit .env.production with strong random credentials and your real HTTPS CORS_ORIGIN & IMAGE_TAG

# 2. Validate the resolved configuration
docker compose -f docker-compose.prod.yml --env-file .env.production config -q

# 3. Pull versioned images and start services
docker compose -f docker-compose.prod.yml --env-file .env.production pull
docker compose -f docker-compose.prod.yml --env-file .env.production up -d
```

---

## Image Tagging & Secrets Management

- **Tagging strategy:**
  - Local development uses `dev` (`nexpulse-api:dev`, `nexpulse-worker:dev`, `nexpulse-frontend:dev`).
  - Production releases **never** rely on mutable `:latest` tags. Always deploy an immutable Git commit SHA (e.g., `sha-c14ae42`) or semantic release tag (e.g., `v2.5.0`) so rollbacks are deterministic.
- **Secrets hygiene:**
  - Never pass database passwords or API tokens as Dockerfile `ARG` or `ENV` instructions, and never commit `.env` or `.env.production` to Git (both are ignored in `.gitignore` and `.dockerignore`).
  - Generate strong passwords with `openssl rand -base64 32` (avoid URI-reserved characters like `@`, `:`, `/`, `?` in `MONGO_ROOT_PASSWORD`, or URL-encode them).
  - Restrict host permissions on `.env.production` to `chmod 600 .env.production`.

---

## Common Operations & Troubleshooting

```bash
# Build individual production images manually
docker build --target api -t nexpulse-api:dev ./backend
docker build --target worker -t nexpulse-worker:dev ./backend
docker build -t nexpulse-frontend:dev ./frontend

# Check service status and healthchecks
docker compose ps

# Follow structured JSON logs from API and worker
docker compose logs -f api worker

# Inspect MongoDB collections via mongosh
docker exec -it nexpulse_mongo mongosh -u admin -p secret --authenticationDatabase admin uptime_monitor

# Stop and remove containers while preserving MongoDB volumes
docker compose down

# Stop containers AND delete local volumes (wipes local DB data)
docker compose down -v
```
