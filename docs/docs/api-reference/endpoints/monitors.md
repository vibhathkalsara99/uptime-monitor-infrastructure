---
id: monitors
title: Monitors API
sidebar_position: 1
---

# 📡 Monitors API

Base path: `/api/monitors`

All endpoints validate input strictly, return `X-Request-Id` response headers, and emit standardized error payloads:
```json
{
  "status": "error",
  "code": "BLOCKED_IP_ADDRESS",
  "message": "Target URL: Target resolves to a disallowed private IP address.",
  "requestId": "..."
}
```

---

## GET /api/monitors

Retrieves a paginated list of monitors along with an aggregate summary across **all** monitors.

**Query Parameters**
- `page` (optional, default `1`): 1-based page number.
- `limit` (optional, default `50`, max `200`): Page size.

**Response `200 OK`**
```json
{
  "status": "success",
  "summary": {
    "totalMonitors": 1,
    "activeMonitors": 1,
    "upMonitors": 1,
    "downMonitors": 0,
    "overallUptimePercentage": 99.9
  },
  "pagination": {
    "page": 1,
    "limit": 50,
    "totalItems": 1,
    "totalPages": 1,
    "hasNextPage": false,
    "hasPreviousPage": false
  },
  "data": [
    {
      "_id": "64f1a2b3c4d5e6f7a8b9c0d1",
      "name": "My Production Server",
      "url": "https://myapp.com/",
      "intervalMinutes": 5,
      "status": "UP",
      "expectedStatusCode": 200,
      "timeoutMs": 10000,
      "failureThreshold": 2,
      "recoveryThreshold": 2,
      "isActive": true,
      "uptimePercentage": 99.9,
      "lastCheckedAt": "2026-12-14T10:05:00.000Z",
      "nextCheckAt": "2026-12-14T10:10:03.000Z"
    }
  ]
}
```

---

## POST /api/monitors

Creates a new monitor after running full SSRF URL validation (protocol, credentials, port, DNS resolution, IPv4/IPv6 CIDR & cloud metadata blocklists) on `url` and optional `webhookUrl`.

**Request Body**
```json
{
  "name": "My Server",
  "url": "https://myapp.com/health",
  "intervalMinutes": 5,
  "expectedStatusCode": 200,
  "timeoutMs": 10000,
  "failureThreshold": 2,
  "recoveryThreshold": 2,
  "webhookUrl": "https://hooks.slack.com/services/...",
  "alertEmail": "ops@example.com"
}
```
- Required: `name`, `url` (public `http://` or `https://` URL).
- Optional: `intervalMinutes` (`1..1440`, default `5`), `expectedStatusCode` (`100..599`, default `200`), `timeoutMs` (`1000..60000`, default `10000`), `failureThreshold` (`1..10`, default `2`), `recoveryThreshold` (`1..10`, default `2`), `webhookUrl`, `alertEmail`.

**Responses**
- `201 Created`: `{ "status": "success", "data": { ... } }`
- `400 Bad Request`: Validation or SSRF policy failure (`VALIDATION_ERROR`, `INVALID_URL`, `DISALLOWED_PROTOCOL`, `CREDENTIALS_NOT_ALLOWED`, `DISALLOWED_PORT`, `DNS_RESOLUTION_FAILED`, `BLOCKED_IP_ADDRESS`, `CLOUD_METADATA_BLOCKED`).

---

## GET /api/monitors/:id

Retrieves a single monitor by its MongoDB ObjectId.

- `200 OK`: `{ "status": "success", "data": { ... } }`
- `400 Bad Request` (`INVALID_ID`) or `404 Not Found` (`NOT_FOUND`).

---

## PUT /api/monitors/:id

Updates a monitor's configuration. All body fields are optional. Re-validates `url` and `webhookUrl` against SSRF policy, allows clearing optional fields with `""`, and resets `nextCheckAt` when resuming a paused monitor or changing `intervalMinutes`.

- `200 OK`: `{ "status": "success", "data": { ... } }`
- `400 Bad Request` or `404 Not Found`.

---

## DELETE /api/monitors/:id

Deletes a monitor permanently, cascade-deletes all associated `PingLog` documents, and invokes the `ScheduleLifecycleHook` deletion callback.

**Response `200 OK`**
```json
{
  "status": "success",
  "message": "Monitor 'My Server' and all associated logs deleted successfully."
}
```

---

## GET /api/monitors/:id/logs

Fetches paginated check history (`PingLog` documents) for a monitor and calculates sampled availability and average latency over the returned page.

**Query Parameters**
- `page` (optional, default `1`)
- `limit` (optional, default `50`, clamped to `1..500`)

**Response `200 OK`**
```json
{
  "status": "success",
  "sla": {
    "totalPings": 4,
    "successfulPings": 3,
    "failedPings": 1,
    "slaUptimePercentage": 75,
    "averageResponseTimeMs": 178
  },
  "pagination": {
    "page": 1,
    "limit": 50,
    "totalItems": 4,
    "totalPages": 1,
    "hasNextPage": false,
    "hasPreviousPage": false
  },
  "data": [
    {
      "_id": "64f1a2b3c4d5e6f7a8b9c0d2",
      "monitorId": "64f1a2b3c4d5e6f7a8b9c0d1",
      "statusCode": 200,
      "responseTimeMs": 150,
      "isUp": true,
      "errorCategory": "NONE",
      "redirectCount": 0,
      "startedAt": "2026-12-14T10:04:59.850Z",
      "completedAt": "2026-12-14T10:05:00.000Z",
      "workerId": "host-1234-ab12cd34",
      "timestamp": "2026-12-14T10:05:00.000Z"
    }
  ]
}
```
