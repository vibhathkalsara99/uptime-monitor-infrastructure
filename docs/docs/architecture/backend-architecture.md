---
id: backend-architecture
title: Backend Architecture
sidebar_position: 5
---

# ⚙️ Backend Architecture

## Technology Stack
- **Node.js 20 LTS** (pinned in `.nvmrc`) — JavaScript runtime
- **Express 4.x** — HTTP API framework
- **TypeScript (strict)** — Static typing (`exactOptionalPropertyTypes: true`)
- **Mongoose** — MongoDB ODM
- **Jest + Supertest + mongodb-memory-server** — Unit & integration testing (100 tests across 11 suites)

## Two Processes, One Backend Codebase

Rather than splitting into microservices prematurely, `backend/` compiles two independent entry points sharing models, config, SSRF validation, and structured logging:

- **`dist/server.js` (`npm run dev` / `npm start`):** Express REST API server only.
- **`dist/worker.js` (`npm run dev:worker` / `npm run start:worker`):** Standalone monitoring worker process.

## Folder Structure

```text
backend/src/
├── app.ts                  ← Express app factory (createApp) — independently testable
├── server.ts               ← API process bootstrap & graceful shutdown
├── worker.ts               ← Monitoring worker bootstrap & graceful shutdown
├── config/
│   ├── env.ts              ← Startup-validated typed config (API, SSRF, Worker)
│   └── database.ts         ← connectDatabase, disconnectDatabase, checkDatabaseHealth
├── monitoring/
│   ├── ipClassifier.ts     ← Exact IPv4/IPv6 CIDR & cloud metadata classifier
│   ├── urlPolicy.ts        ← SSRF target policy, DNS resolution & IP pinning
│   ├── types.ts            ← ErrorCategory, ProbeOptions, ProbeResult, MonitorCheckJob
│   ├── httpProbe.ts        ← Stateless pinned-IP Node http/https probe engine
│   ├── stateTransition.ts  ← Consecutive failure/recovery thresholds & idempotent alerts
│   ├── scheduleLifecycle.ts← Schedule hook boundary (no-op locally; EventBridge in Phase 7)
│   ├── jobDispatcher.ts    ← CheckDispatcher interface & LocalJobDispatcher concurrency pool
│   ├── scheduler.ts        ← Due-monitor atomic MongoDB lease scheduler
│   └── resultProcessor.ts  ← Transient retries, PingLog writes, atomic Monitor state & alerts
├── middleware/             ← X-Request-Id, structured request logger, centralized error handler
├── controllers/            ← Monitor CRUD, SSRF enforcement, pagination & logs
├── routes/                 ← Express routers (/api/monitors)
├── models/                 ← Mongoose schemas (Monitor, PingLog) + indexes
├── services/               ← SSRF-hardened alertService.ts
├── utils/                  ← Structured redacted logger, AppError, asyncHandler
└── __tests__/              ← Unit & integration test suites
```

## Separation of Scheduling, Dispatching, and Probe Execution

1. **Scheduling (`scheduler.ts`)** decides *when* a monitor is due (`nextCheckAt <= now`) and claims it atomically with an expiring MongoDB lease (`leaseOwner`, `leaseExpiresAt`).
2. **Dispatching (`jobDispatcher.ts`)** hands a `MonitorCheckJob` to a concurrency-bounded execution pool (`CheckDispatcher`).
3. **Probe Execution (`httpProbe.ts`)** performs pure, stateless, SSRF-safe HTTP/HTTPS probing with pinned-IP lookup, manual redirect re-validation, total deadline timeout, and bounded response reading — with zero MongoDB coupling.
4. **Result Processing (`resultProcessor.ts`)** handles transient retries, persists `PingLog`, runs the pure `evaluateMonitorTransition()` state machine, commits the `Monitor` update atomically against the active lease, and triggers idempotent alerts.
