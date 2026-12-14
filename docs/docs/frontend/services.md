---
id: services
title: Services
sidebar_position: 1
---

# 🔌 Frontend API Service

`frontend/src/services/api.ts` encapsulates all HTTP communication with the NexPulse backend (`VITE_API_URL`, defaulting to `http://localhost:5000/api/monitors`).

## Typed Error Handling (`ApiError`)

Every non-2xx API response is normalized into an `ApiError` instance containing:
- `status`: HTTP status code (e.g. `400`, `404`, `502`)
- `code`: Backend error code (e.g. `CLOUD_METADATA_BLOCKED`, `BLOCKED_IP_ADDRESS`, `VALIDATION_ERROR`, `HTTP_502`)
- `requestId`: Correlation ID from payload or `X-Request-Id` header
- `message`: User-displayable sanitized error message

Non-JSON responses (such as reverse-proxy `502 Bad Gateway` HTML pages) are handled safely without throwing JSON parse exceptions.

## Exported Functions

| Function | Endpoint | Notes |
|---|---|---|
| `fetchMonitors({ page?, limit?, signal? })` | `GET /api/monitors` | Returns global `summary`, `pagination`, and paginated `data` |
| `fetchMonitorLogs(id, { page?, limit?, signal? })` | `GET /api/monitors/:id/logs` | Returns page `sla`, `pagination`, and check `data` |
| `createMonitor(data)` | `POST /api/monitors` | Sends config including thresholds, webhook, and email |
| `updateMonitor(id, data)` | `PUT /api/monitors/:id` | Supports partial updates and clearing optional fields via `""` |
| `deleteMonitor(id)` | `DELETE /api/monitors/:id` | Deletes monitor and triggers cascade log cleanup |
