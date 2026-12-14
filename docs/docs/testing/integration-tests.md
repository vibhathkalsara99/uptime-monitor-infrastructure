---
id: integration-tests
title: Integration Tests
sidebar_position: 1
---

# 🔗 Integration & Smoke Tests

All integration tests run completely offline and hermetically using `mongodb-memory-server`, controlled local `127.0.0.1` HTTP servers, and injected mock DNS resolvers (never contacting external internet hosts or real cloud metadata endpoints).

## Backend Integration Suites (`cd backend && npm test`)

| Suite | Scenarios Verified |
|---|---|
| `health.test.ts` | `/health`, `/health/live`, `/health/ready` (`200` connected & `503` degraded), `X-Request-Id`, explicit CORS allowlist (`403 CORS_NOT_ALLOWED`), `404` handling |
| `middleware.test.ts` | `X-Request-Id` generation & sanitization, structured access logging (query-free path), `AppError` / `ValidationError` / invalid JSON mapping, secret redaction in error responses |
| `monitors.test.ts` | Full CRUD, SSRF URL & webhook rejections (`400`), email validation, pagination + global summary, cascade `PingLog` deletion, `ScheduleLifecycleHook` invocations |
| `logs.test.ts` | Paginated check history, SLA calculation, invalid `limit` sanitization |
| `httpProbe.test.ts` | Controlled local HTTP server: 200/204/500, timeouts, external `AbortSignal`, DNS & `ECONNREFUSED` errors, default SSRF blocking, blocked cloud-metadata redirects, `maxRedirects`, **DNS rebinding pinned-IP proof**, bounded response size (`Content-Length` & streaming) |
| `schedulerWorker.test.ts` | Global `WORKER_MAX_CONCURRENCY` cap, simultaneous two-worker atomic lease deduplication, expired lease crash recovery, missed-check single catch-up, thresholds + idempotent alerts, transient retry/backoff vs non-retried errors, DB persistence error resilience, shutdown cancellation lease release |
| `alertService.test.ts` | SSRF-safe pinned-IP webhook POST (`200`, `500`, timeout, cloud-metadata block), secret-free structured logging, simulated email dispatch, and idempotent `PingLog` TTL index creation |

## Frontend Workflow Smoke Tests (`cd frontend && npm test`)

- `App.test.tsx`: Exercises end-to-end mocked-API dashboard flows — initial load, status filtering, creating a monitor with thresholds, pausing/resuming, editing, opening `LogsModal`, deleting via accessible `ConfirmModal` (zero `window.confirm`), theme toggle, and API outage recovery via Retry.
