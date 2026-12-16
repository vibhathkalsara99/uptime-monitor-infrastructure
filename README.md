# NexPulse — Website Uptime Monitoring, Health Checks & Alerting

A full-stack uptime-monitoring platform for registering websites and API endpoints, running scheduled periodic HTTP health checks, measuring response latency, recording check history, calculating sampled availability, and dispatching threshold-confirmed outage and recovery alerts.

---

## Repository Structure

```text
uptime-monitor-infrastructure/
├── .nvmrc                             # Pinned Node.js LTS version (20)
├── backend/                           # Node.js + Express + TypeScript (API + Monitoring Worker)
│   ├── src/
│   │   ├── app.ts                     # Express app factory (middleware, CORS, health, routes, errors)
│   │   ├── server.ts                  # API server bootstrap & graceful shutdown
│   │   ├── worker.ts                  # Standalone monitoring worker bootstrap & graceful shutdown
│   │   ├── config/
│   │   │   ├── env.ts                 # Startup-validated typed configuration (API, SSRF, Worker)
│   │   │   └── database.ts            # MongoDB connect, disconnect & readiness health check
│   │   ├── monitoring/                # Decoupled monitoring engine
│   │   │   ├── ipClassifier.ts        # IPv4/IPv6 CIDR & cloud metadata classifier
│   │   │   ├── urlPolicy.ts           # SSRF target validation, DNS resolution & IP pinning
│   │   │   ├── types.ts               # Shared probe, job, and ErrorCategory contracts
│   │   │   ├── httpProbe.ts           # Stateless pinned-IP HTTP/HTTPS probe engine
│   │   │   ├── stateTransition.ts     # Consecutive failure/recovery thresholds & idempotent alerts
│   │   │   ├── scheduleLifecycle.ts   # Schedule lifecycle hook (Phase 7 EventBridge boundary)
│   │   │   ├── jobDispatcher.ts       # CheckDispatcher interface & LocalJobDispatcher concurrency pool
│   │   │   ├── scheduler.ts           # Atomic MongoDB lease due-monitor scheduler
│   │   │   └── resultProcessor.ts     # Retries, PingLog writes, atomic Monitor state & alert trigger
│   │   ├── middleware/                # X-Request-Id, structured request logger, centralized error handler
│   │   ├── controllers/               # Monitor CRUD, SSRF enforcement, pagination & logs
│   │   ├── models/                    # Monitor & PingLog Mongoose schemas + indexes
│   │   ├── routes/                    # /api/monitors Express router
│   │   ├── services/alertService.ts   # SSRF-safe pinned-IP webhook & structured alert dispatcher
│   │   ├── utils/                     # Structured JSON logger (redacted), AppError, asyncHandler
│   │   └── __tests__/                 # Jest + Supertest + mongodb-memory-server test suites (105 tests)
│   ├── Dockerfile                     # Multi-stage, multi-target non-root image (api & worker)
│   ├── .dockerignore
│   ├── .env.example
│   ├── jest.config.js
│   ├── package.json
│   └── tsconfig.json
├── frontend/                          # React 18 + TypeScript + Vite dashboard SPA
│   ├── src/
│   │   ├── components/                # Navbar, SummaryBar, MonitorCard, AddEditModal, LogsModal, ResponseTimeChart, ConfirmModal, PaginationControls
│   │   ├── services/api.ts            # Typed REST API client (ApiError, pagination, non-JSON safety)
│   │   ├── utils/dateTime.ts          # Date, relative time & latency formatting helpers
│   │   ├── types/monitor.ts           # Shared TypeScript interfaces
│   │   ├── __tests__/                 # Vitest + React Testing Library unit & smoke tests (38 tests)
│   │   ├── App.tsx
│   │   └── main.tsx
│   ├── Dockerfile                     # Multi-stage build → unprivileged Nginx (port 8080)
│   ├── nginx.conf                     # SPA routing + /api & /health reverse proxy + /nginx-health
│   ├── .dockerignore
│   ├── .env.example
│   ├── .eslintrc.cjs
│   ├── package.json
│   └── vite.config.ts
├── docs/                              # Docusaurus 3 documentation site & ADRs
├── .github/workflows/                 # GitHub Actions (docs deployment)
├── docker-compose.yml                 # Full-stack local dev Compose (mongo, mongo-express, api, worker, frontend)
├── docker-compose.prod.yml            # Hardened production Compose (private networks, no dev tools, required secrets)
├── .env.production.example            # Production Compose environment template
└── README.md
```

---

## Quick Start (Local Development)

### Prerequisites

- [Node.js](https://nodejs.org/) v20 LTS (pinned in `.nvmrc`)
- [npm](https://www.npmjs.com/) v9+
- [Docker](https://www.docker.com/) & Docker Compose v2

### Option A — One-Command Full Stack with Docker Compose (Recommended)

```bash
# Build and start MongoDB, Mongo Express, API, Worker, and Frontend
docker compose up -d --build

# Verify all services are healthy
docker compose ps
```

- **Dashboard UI (Nginx SPA + API proxy):** `http://localhost:8080`
- **Backend API:** `http://localhost:5000` (`/health/live`, `/health/ready`)
- **Mongo Express (Dev DB UI):** `http://localhost:8081`
- **Stop containers (keeps DB volumes):** `docker compose down`

For hardened production deployments (no `mongo-express`, required secrets, private internal MongoDB network, immutable image tags), see [docker-compose.prod.yml](./docker-compose.prod.yml), [.env.production.example](./.env.production.example), and `docs/docs/devops/docker.md`.

### Option B — Local Node.js Development (Hot Reload)

#### 1. Start MongoDB & Mongo Express Only

```bash
docker compose up -d mongo mongo-express
```

- **MongoDB:** `mongodb://admin:secret@localhost:27017/uptime_monitor?authSource=admin`
- **Mongo Express (Dev UI):** `http://localhost:8081`

#### 2. Configure Environment Variables

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

#### 3. Start the Backend API Server (Terminal 1)

```bash
cd backend
npm ci
npm run dev
```

- API server: `http://localhost:5000`
- Liveness probe: `http://localhost:5000/health/live`
- Readiness probe (MongoDB ping): `http://localhost:5000/health/ready`

#### 4. Start the Standalone Monitoring Worker (Terminal 2)

```bash
cd backend
npm run dev:worker
```

- Runs independently from the API server, claims due monitors via atomic MongoDB leases, executes pinned-IP SSRF-safe HTTP checks with bounded concurrency, persists `PingLog` history, and dispatches threshold-confirmed alerts.

#### 5. Start the Frontend Dashboard (Terminal 3)

```bash
cd frontend
npm ci
npm run dev
```

- Dashboard UI: `http://localhost:5173`

---

## Testing, Linting & Building

### Backend (`cd backend`)

```bash
npm run qa            # Full gate: format:check + type-check + lint + build + test:coverage
npm run type-check    # TypeScript strict check
npm run lint          # ESLint + Prettier (--max-warnings=0)
npm run build         # Compile dist/server.js and dist/worker.js
npm test              # Jest + Supertest + mongodb-memory-server (12 suites, 105 tests)
npm run test:coverage # Jest with enforced coverage thresholds
npm run audit:prod    # Production dependency vulnerability check
```

### Frontend (`cd frontend`)

```bash
npm run qa            # Full gate: format:check + type-check + lint + build + test:coverage
npm run type-check    # TypeScript strict check
npm run lint          # ESLint + Prettier (--max-warnings=0)
npm run build         # Type-check + Vite production bundle
npm test              # Vitest + React Testing Library (8 suites, 38 tests)
npm run test:coverage # Vitest v8 coverage with enforced thresholds
npm run audit:prod    # Production dependency vulnerability check
```

### Documentation (`cd docs`)

```bash
npm ci
npm start            # Local Docusaurus dev server (http://localhost:3000)
npm run build        # Build static docs site
```

---

## Current Architecture (Phase 5 Complete)

- **Hardened Docker Containerization (`Dockerfile`, `docker-compose.yml`, `docker-compose.prod.yml`):** Separate multi-stage, non-root Alpine images for `api` (`node`), `worker` (`node` with zero-port heartbeat health check), and `frontend` (`nginx-unprivileged` serving the SPA + reverse-proxying `/api/*` and `/health/*`). Production Compose enforces fail-fast secrets, immutable tagged images, read-only root filesystems, dropped capabilities, log rotation, resource limits, and 3-network segmentation (`internal: true` MongoDB network).
- **Automated Quality Gates (`npm run qa`):** Backend (12 suites, 105 tests) and Frontend (8 suites, 38 tests) enforce Prettier, TypeScript strict checks, ESLint `--max-warnings=0`, production builds, and coverage thresholds.
- **Accessible Dashboard & Workflows (`frontend/`):** Full monitor CRUD with threshold controls (`failureThreshold`/`recoveryThreshold`), server-backed pagination for monitors and check history, SVG response-time history charts, accessible `ConfirmModal` & `aria-live` toast feedback (zero `window.confirm`/`alert`), keyboard navigation (`Escape`, skip-link, `:focus-visible`), and mobile-responsive layouts.

- **Decoupled API & Worker:** `server.ts` serves REST API requests only; `worker.ts` runs scheduling, dispatching, probing, persistence, and alerting independently.
- **Provider-Independent Scheduling & Dispatching:** `MonitoringScheduler` claims due monitors (`nextCheckAt <= now`) via expiring atomic MongoDB leases with symmetric jitter and single catch-up on missed checks; `CheckDispatcher` (`LocalJobDispatcher`) enforces global concurrency and graceful draining — designed so Phase 7 AWS EventBridge Scheduler + SQS swaps in without rewriting probe or state logic.
- **SSRF Protection & Pinned-IP Probing:** Both the API and worker enforce `urlPolicy.ts` (HTTP/HTTPS only, no credentials, port allowlist, IPv4/IPv6 CIDR & cloud metadata blocklists). `httpProbe.ts` uses Node native `http`/`https` with a pinned-IP custom `lookup` to prevent DNS rebinding, manually re-validates every redirect hop, enforces total timeouts and bounded response sizes, and classifies sanitized `ErrorCategory` codes.
- **Threshold-Confirmed State Transitions & Idempotent Alerts:** Consecutive failure/recovery thresholds (default `2`) prevent false alarms from single transient blips, O(1) incremental counters compute sampled availability, and lease-checked updates guarantee at-most-once transition alerts.
- **Honest Monitoring Semantics:** Dashboard and docs report **Check Interval**, **Last Check**, **Sampled Availability**, and estimated **Detection Delay** rather than claiming continuous or real-time monitoring.

---

## Author

**Vibhath Kalsara**

## License

[MIT](./LICENSE)
