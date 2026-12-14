# NexPulse — Automated Server Uptime Monitor

A full-stack uptime-monitoring platform for registering websites and API endpoints, periodically checking availability, measuring response times, storing monitoring history, and triggering alerts on outages and recoveries.

---

## Repository Structure

```text
uptime-monitor-infrastructure/
├── .nvmrc                       # Pinned Node.js LTS version (20)
├── backend/                     # Node.js + Express + TypeScript REST API
│   ├── src/
│   │   ├── app.ts               # Express app factory (middleware, CORS, health, routes, errors)
│   │   ├── server.ts            # Process bootstrap, DB connect, SIGINT/SIGTERM graceful shutdown
│   │   ├── config/
│   │   │   ├── env.ts           # Startup-validated typed environment configuration
│   │   │   └── database.ts      # MongoDB connect, disconnect & readiness health check
│   │   ├── middleware/          # X-Request-Id, structured request logger, centralized error handler
│   │   ├── controllers/         # Monitor CRUD & SLA log controllers
│   │   ├── models/              # Monitor & PingLog Mongoose schemas
│   │   ├── routes/              # /api/monitors Express router
│   │   ├── services/            # Polling engine & alert service (decoupled in Phase 2)
│   │   ├── utils/               # Structured JSON logger (redacted), AppError, asyncHandler
│   │   └── __tests__/           # Jest + Supertest + mongodb-memory-server test suites
│   ├── .env.example
│   ├── jest.config.js
│   ├── package.json
│   └── tsconfig.json
├── frontend/                    # React 18 + TypeScript + Vite dashboard SPA
│   ├── src/
│   │   ├── components/          # Navbar, SummaryBar, MonitorCard, AddEditModal, LogsModal
│   │   ├── services/api.ts      # REST API client
│   │   ├── types/monitor.ts     # Shared TypeScript interfaces
│   │   ├── __tests__/           # Vitest + React Testing Library unit tests
│   │   ├── App.tsx
│   │   └── main.tsx
│   ├── .env.example
│   ├── .eslintrc.cjs
│   ├── package.json
│   └── vite.config.ts
├── docs/                        # Docusaurus 3 documentation site
├── .github/workflows/           # GitHub Actions (docs deployment)
├── docker-compose.yml           # Local MongoDB 7 + Mongo Express
└── README.md
```

---

## Quick Start (Local Development)

### Prerequisites

- [Node.js](https://nodejs.org/) v20 LTS (pinned in `.nvmrc`)
- [npm](https://www.npmjs.com/) v9+
- [Docker](https://www.docker.com/) & Docker Compose v2

### 1. Start MongoDB & Mongo Express

```bash
docker compose up -d
```

- **MongoDB:** `mongodb://admin:secret@localhost:27017/uptime_monitor?authSource=admin`
- **Mongo Express (Dev UI):** `http://localhost:8081`

### 2. Configure Environment Variables

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

### 3. Start the Backend API

```bash
cd backend
npm ci
npm run dev
```

- API server: `http://localhost:5000`
- Liveness check: `http://localhost:5000/health/live`
- Readiness check (includes MongoDB ping): `http://localhost:5000/health/ready`
- Legacy health endpoint: `http://localhost:5000/health`

### 4. Start the Frontend Dashboard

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
npm run type-check   # TypeScript strict check
npm run lint         # ESLint + Prettier (--max-warnings=0)
npm run build        # Compile to dist/
npm test             # Jest + Supertest unit & integration tests (in-memory MongoDB)
```

### Frontend (`cd frontend`)

```bash
npm run type-check   # TypeScript strict check
npm run lint         # ESLint + Prettier (--max-warnings=0)
npm run build        # Type-check + Vite production bundle
npm test             # Vitest + React Testing Library unit tests
```

### Documentation (`cd docs`)

```bash
npm ci
npm start            # Local Docusaurus dev server (http://localhost:3000)
npm run build        # Build static docs site
```

---

## Current Architecture (Roadmap Phase 1 Complete)

- **Separated App & Server Lifecycle:** `app.ts` builds the Express application (`createApp()`) independently from `server.ts`, which validates environment variables, connects MongoDB, listens on `PORT`, and handles controlled `SIGINT`/`SIGTERM` graceful shutdown.
- **Validated Configuration:** `config/env.ts` validates required variables at startup per environment (`development`, `test`, `production`) and enforces an explicit non-wildcard CORS origin allowlist.
- **Structured Logging & Tracing:** Every request gets an `X-Request-Id` header and emits single-line JSON logs with automatic redaction of sensitive keys (`password`, `token`, `authorization`, `cookie`, `secret`, `mongoUri`) and URI credentials.
- **Operational Health Probes:** `/health/live` reports process liveness; `/health/ready` verifies live MongoDB connectivity (`200` when healthy, `503` when degraded).
- **Monitoring Engine (Next — Phase 2):** Currently runs an in-process 60-second polling ticker (`pollingService.ts`), scheduled to be decoupled into a dedicated SSRF-safe `worker.ts` monitoring engine in Phase 2.

---

## Tech Stack

| Layer         | Technology                                  |
|---------------|---------------------------------------------|
| Frontend      | React 18, TypeScript, Vite                  |
| Backend       | Node.js 20, Express, TypeScript, Mongoose   |
| Database      | MongoDB 7 (Docker Compose + Mongo Express)  |
| Testing       | Jest, Supertest, Vitest, Testing Library    |
| Code Quality  | ESLint, Prettier, TypeScript strict mode    |
| Documentation | Docusaurus 3                                |

---

## Author

**Vibhath Kalsara**

## License

[MIT](./LICENSE)
