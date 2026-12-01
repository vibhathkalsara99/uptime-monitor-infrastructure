---
id: monitors
title: Monitors API
sidebar_position: 1
---

# 📡 Monitors API

Base path: `/api/monitors`

---

## GET /api/monitors

Retrieves all configured monitors along with an aggregate system summary.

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
  "data": [
    {
      "_id": "64f1a2b3c4d5e6f7a8b9c0d1",
      "name": "My Production Server",
      "url": "https://myapp.com",
      "intervalMinutes": 5,
      "status": "UP",
      "expectedStatusCode": 200,
      "timeoutMs": 10000,
      "isActive": true,
      "uptimePercentage": 99.9,
      "lastCheckedAt": "2026-09-01T10:05:00.000Z",
      "createdAt": "2026-09-01T10:00:00.000Z",
      "updatedAt": "2026-09-01T10:05:00.000Z"
    }
  ]
}
```

---

## POST /api/monitors

Creates a new monitor.

**Request Body**
```json
{
  "name": "My Server",
  "url": "https://myapp.com",
  "intervalMinutes": 5,
  "expectedStatusCode": 200,
  "timeoutMs": 10000,
  "webhookUrl": "https://hooks.slack.com/services/...",
  "alertEmail": "ops@example.com"
}
```
- Required: `name`, `url` (valid `http://` or `https://` URL).
- Optional: `intervalMinutes` (1–1440, default `5`), `expectedStatusCode` (100–599, default `200`), `timeoutMs` (1000–60000, default `10000`), `webhookUrl`, `alertEmail`.

**Response `201 Created`**
```json
{
  "status": "success",
  "data": {
    "_id": "64f1a2b3c4d5e6f7a8b9c0d1",
    "name": "My Server",
    "url": "https://myapp.com",
    "intervalMinutes": 5,
    "status": "UNKNOWN",
    "expectedStatusCode": 200,
    "timeoutMs": 10000,
    "isActive": true,
    "uptimePercentage": 100
  }
}
```

**Validation Error `400 Bad Request`**
```json
{
  "status": "error",
  "message": "Monitor name and URL are required."
}
```

---

## GET /api/monitors/:id

Retrieves a single monitor by its MongoDB ObjectId.

**Response `200 OK`**: `{ "status": "success", "data": { ... } }`

**Errors**: `400 Bad Request` (invalid ObjectId format) or `404 Not Found`.

---

## PUT /api/monitors/:id

Updates an existing monitor's configuration. All body fields are optional.

**Request Body**
```json
{
  "name": "Updated Name",
  "intervalMinutes": 10,
  "isActive": false,
  "webhookUrl": "",
  "alertEmail": ""
}
```

**Response `200 OK`**: `{ "status": "success", "data": { ... } }`

**Errors**: `400 Bad Request` (invalid ID or validation failure) or `404 Not Found`.

---

## DELETE /api/monitors/:id

Deletes a monitor permanently and cascade-deletes all associated `PingLog` documents.

**Response `200 OK`**
```json
{
  "status": "success",
  "message": "Monitor 'My Server' and all associated logs deleted successfully."
}
```

---

## GET /api/monitors/:id/logs

Fetches recent ping logs for a monitor and calculates SLA metrics over the returned slice.

**Query Parameters**
- `limit` (optional): Number of recent logs to return. Defaults to `50`, clamped to `1..500`.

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
  "data": [
    {
      "_id": "64f1a2b3c4d5e6f7a8b9c0d2",
      "monitorId": "64f1a2b3c4d5e6f7a8b9c0d1",
      "statusCode": 200,
      "responseTimeMs": 150,
      "isUp": true,
      "timestamp": "2026-09-01T10:05:00.000Z"
    }
  ]
}
```
