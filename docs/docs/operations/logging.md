---
id: logging
title: Logging
sidebar_position: 1
---

# 📜 Structured Logging

NexPulse emits single-line **structured JSON logs** from `backend/src/utils/logger.ts` to `stdout` (`debug`, `info`, `warn`) and `stderr` (`error`), making logs ready for Docker log drivers, CloudWatch Logs, and Grafana/Loki ingestion.

## Log Entry Format

```json
{
  "timestamp": "2026-12-14T07:00:00.000Z",
  "level": "info",
  "service": "nexpulse-api",
  "requestId": "9f8c6d1e-2b5a-4f88-9c3d-1a2b3c4d5e6f",
  "method": "GET",
  "path": "/api/monitors",
  "statusCode": 200,
  "durationMs": 14,
  "message": "HTTP request completed"
}
```

## Log Levels

Controlled via the `LOG_LEVEL` environment variable:

| Level | Default Environment | Usage |
|---|---|---|
| `debug` | `development` | Verbose diagnostic events |
| `info` | `production` | Normal lifecycle events and 2xx/3xx HTTP requests |
| `warn` | — | Client 4xx errors, CORS rejections, duplicate shutdown signals |
| `error` | `test` | Server 5xx errors, startup failures, DB failures |

## Request Correlation (`X-Request-Id`)

`backend/src/middleware/requestId.ts` assigns every request an ID:
- Preserves an incoming `X-Request-Id` header if it matches `^[A-Za-z0-9._-]{1,128}$`.
- Generates a random UUID otherwise.
- Echoes `X-Request-Id` in the response header and attaches `requestId` to access and error logs.

## Automatic Secret Redaction

To prevent leaking credentials into logs or error responses:
- Keys matching sensitive names (`password`, `token`, `authorization`, `cookie`, `set-cookie`, `secret`, `apiKey`, `mongoUri`, `privateKey`, etc.) are recursively replaced with `[REDACTED]`.
- Credentials inside URIs (e.g. `mongodb://user:pass@host`) and `Bearer` / `Basic` tokens inside strings and `Error` messages are automatically redacted.
- HTTP access logs record `req.path` without query strings so query tokens are not logged.
- Circular objects are safely serialized as `[Circular]`.
