---
id: health-checks
title: Health Checks API
sidebar_position: 2
---

# ❤️ Operational Health Checks API

NexPulse exposes separate **liveness** and **readiness** endpoints for container health checks, load balancers, and deployment validation. Every response includes an `X-Request-Id` header for log correlation.

---

## GET /health/live

Fast process **liveness** probe. Confirms the Node.js HTTP server process is running without querying external dependencies.

**Response `200 OK`**
```json
{
  "status": "ok",
  "check": "liveness",
  "service": "nexpulse-api",
  "uptimeSeconds": 142,
  "timestamp": "2026-12-14T07:00:00.000Z"
}
```

---

## GET /health/ready

Dependency **readiness** probe. Verifies active MongoDB connectivity by checking Mongoose connection state and running `admin().ping()`.

**Response `200 OK` (Ready)**
```json
{
  "status": "ok",
  "check": "readiness",
  "service": "nexpulse-api",
  "dependencies": {
    "mongodb": {
      "status": "up",
      "latencyMs": 2
    }
  },
  "timestamp": "2026-12-14T07:00:00.000Z"
}
```

**Response `503 Service Unavailable` (Not Ready)**
```json
{
  "status": "error",
  "check": "readiness",
  "service": "nexpulse-api",
  "dependencies": {
    "mongodb": {
      "status": "down",
      "error": "MongoDB connection is not established"
    }
  },
  "timestamp": "2026-12-14T07:00:00.000Z"
}
```

---

## GET /health

Backward-compatible basic health endpoint retained for existing tooling and local smoke checks.

**Response `200 OK`**
```json
{
  "status": "ok",
  "service": "nexpulse-api",
  "message": "Uptime Monitor API is running",
  "environment": "development",
  "timestamp": "2026-12-14T07:00:00.000Z"
}
```
