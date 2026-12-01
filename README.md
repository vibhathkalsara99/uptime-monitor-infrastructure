# Automated Server Uptime Monitor

A full-stack uptime-monitoring platform for registering websites and API endpoints, periodically checking availability, measuring response times, storing monitoring history, and triggering alerts on outages and recoveries.

---

## Repository Structure

```text
uptime-monitor-infrastructure/
├── backend/                     # Node.js + Express + TypeScript REST API & polling engine
│   ├── src/
│   │   ├── config/database.ts   # MongoDB connection bootstrap
│   │   ├── controllers/         # Monitor CRUD & SLA log controllers
│   │   ├── models/              # Monitor & PingLog Mongoose schemas
│   │   ├── routes/              # /api/monitors Express router
│   │   ├── services/            # In-process polling engine & alert service
│   │   ├── utils/               # asyncHandler wrapper
│   │   ├── __tests__/           # Jest + Supertest + mongodb-memory-server tests
│   │   └── server.ts            # Express app entry point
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

- [Node.js](https://nodejs.org/) v20+ (v18+ for app, v20+ required for Docusaurus docs)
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
- Health endpoint: `http://localhost:5000/health`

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
npm test             # Jest + Supertest integration tests (in-memory MongoDB)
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

## Phase 1 Baseline Architecture

- **Frontend:** Single-page React dashboard that polls `GET /api/monitors` every 10 seconds, supports search/status filtering, light/dark themes, monitor CRUD, pause/resume, and historical ping log + SLA inspection.
- **Backend:** Express REST API (`/health`, `/api/monitors`, `/api/monitors/:id`, `/api/monitors/:id/logs`) backed by Mongoose (`Monitor` and `PingLog` collections).
- **Monitoring & Alerting (Current Baseline):** An in-process `setInterval` ticker scans active monitors every 60 seconds, executes HTTP `GET` checks with `AbortController` timeouts, records `PingLog` documents, updates `Monitor` status/uptime, and dispatches webhook POSTs (plus console-logged email simulation) on `UP <-> DOWN` transitions.

### Known Limitations Deferred to Future Phases

- Decoupling the in-process `setInterval` scheduler into cloud-native scheduled workers (EventBridge Scheduler + SQS).
- Adding authentication/authorization, rate limiting, and SSRF protection for monitored/webhook URLs.
- Replacing simulated console email alerting with a real email transport and adding webhook retries/timeouts.
- Adding `PingLog` retention (TTL index) and avoiding per-ping full `countDocuments` scans.
- Adding structured logging, DB readiness checks on `/health`, application Dockerfiles, and CI/CD pipelines.

---

## Tech Stack

| Layer         | Technology                                  |
|---------------|---------------------------------------------|
| Frontend      | React 18, TypeScript, Vite                  |
| Backend       | Node.js, Express, TypeScript, Mongoose      |
| Database      | MongoDB 7 (Docker Compose + Mongo Express)  |
| Testing       | Jest, Supertest, Vitest, Testing Library    |
| Code Quality  | ESLint, Prettier, TypeScript strict mode    |
| Documentation | Docusaurus 3                                |

---

## Author

**Vibhath Kalsara**

## License

[MIT](./LICENSE)
