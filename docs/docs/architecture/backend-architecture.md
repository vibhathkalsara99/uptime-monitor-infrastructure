---
id: backend-architecture
title: Backend Architecture
sidebar_position: 5
---

# ⚙️ Backend Architecture

## Technology Stack
- **Node.js 20 LTS** (pinned in `.nvmrc`) — JavaScript runtime
- **Express 4.x** — HTTP framework
- **TypeScript (strict)** — Static typing
- **Mongoose** — MongoDB ODM
- **Jest + Supertest + mongodb-memory-server** — Unit & integration testing

## Folder Structure

```text
backend/src/
├── app.ts                ← Express application factory (createApp) — independently testable
├── server.ts             ← Process bootstrap, DB connection & SIGINT/SIGTERM graceful shutdown
├── config/
│   ├── env.ts            ← Startup-validated typed environment configuration
│   └── database.ts       ← connectDatabase, disconnectDatabase, checkDatabaseHealth
├── middleware/
│   ├── requestId.ts      ← X-Request-Id correlation middleware
│   ├── requestLogger.ts  ← Structured JSON HTTP access logging
│   └── errorHandler.ts   ← Centralized 404 & error handler with secret redaction
├── controllers/          ← HTTP request handlers
├── routes/               ← Express routers (/api/monitors)
├── models/               ← Mongoose schemas (Monitor, PingLog)
├── services/             ← Polling & alerting services (decoupled into worker.ts in Phase 2)
├── utils/                ← Structured logger, AppError, asyncHandler
└── __tests__/            ← Unit and integration test suites
```

## Request Pipeline & Separation of Concerns

1. **`app.ts` (`createApp`)** builds the Express pipeline without opening a port or connecting to MongoDB:
   `helmet` → `requestIdMiddleware` → `requestLogger` → explicit `CORS` allowlist → JSON/URL parsers (`10kb` limit) → `/health/*` & `/api/monitors` routes → `notFoundHandler` → `createErrorHandler`.
2. **`server.ts`** owns runtime lifecycle only: validates `env.ts` at startup, connects to MongoDB, starts the HTTP server, and registers `SIGINT`/`SIGTERM` handlers (`createShutdownHandler`) that stop accepting new requests, stop background work, close MongoDB, and exit cleanly within `SHUTDOWN_TIMEOUT_MS`.
