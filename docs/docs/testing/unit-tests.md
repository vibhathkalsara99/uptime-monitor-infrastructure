---
id: unit-tests
title: Unit Tests
sidebar_position: 1
---

# 🧪 Unit Tests

## Backend Unit Suites (`backend/src/__tests__/`)
Executed with **Jest** + **ts-jest** (`cd backend && npm test`):

| Suite | Coverage Focus |
|---|---|
| `env.test.ts` | Startup environment validation across `development`, `test`, `production`, wildcard CORS blocking, production SSRF opt-in blocking |
| `logger.test.ts` | Structured JSON log output, log-level filtering, child bindings, circular references, recursive secret & URI credential redaction |
| `urlPolicy.test.ts` | Protocol allowlist, credential ban, port allowlist, IPv4/IPv6 CIDR & cloud IMDS blocklists, multi-record DNS rejection, dev-vs-prod policy |
| `stateTransition.test.ts` | Consecutive failure/recovery thresholds, soft failures, initial `UNKNOWN` transitions, O(1) availability counters, alert idempotency |
| `shutdown.test.ts` | API server and monitoring worker `SIGINT`/`SIGTERM` graceful shutdown ordering, duplicate-signal idempotency, timeout forcing |

## Frontend Unit Suites (`frontend/src/__tests__/`)
Executed with **Vitest** + **React Testing Library** (`cd frontend && npm test`):

| Suite | Coverage Focus |
|---|---|
| `api.test.ts` | Typed `ApiError` extraction (`code`, `requestId`), pagination query params, non-JSON 502 resilience, CRUD requests |
| `dateTime.test.ts` | `formatDateTime`, `formatRelativeTime`, and `formatLatency` edge cases |
| `SummaryBar.test.tsx` | Honest sampled-availability labels and dynamic operational counts |
| `MonitorCard.test.tsx` | Status badges, pause/resume, edit/logs/delete callbacks, accessible buttons |
| `AddEditModal.test.tsx` | Create & edit pre-filling, validation, form submission, cancel/backdrop close |
| `ConfirmModal.test.tsx` | Accessible `alertdialog`, `Escape` close, submitting disabled state |
| `LogsModal.test.tsx` | Response-time SVG chart, error-category badges, log pagination, error Retry |
