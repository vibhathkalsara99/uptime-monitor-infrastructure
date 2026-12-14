---
id: database-design
title: Database Design
sidebar_position: 6
---

# 🗄️ Database Design

## Overview

NexPulse uses **MongoDB 7** accessed through the **Mongoose** ODM with two primary collections: `monitors` and `pinglogs`.

## Collections

### `monitors` Collection ([Monitor.ts](https://github.com/vibhathkalsara99/uptime-monitor-infrastructure/blob/dev/backend/src/models/Monitor.ts))

| Field | Type | Default | Description |
|---|---|---|---|
| `_id` | ObjectId | Auto | Unique monitor identifier |
| `name` | String | Required | Display name (max 100 chars) |
| `url` | String | Required | Normalized HTTP/HTTPS target URL (SSRF-validated) |
| `intervalMinutes` | Number | `5` | Check interval in minutes (`1..1440`) |
| `status` | Enum | `'UNKNOWN'` | Confirmed status: `'UP'`, `'DOWN'`, `'UNKNOWN'` |
| `expectedStatusCode` | Number | `200` | Expected HTTP status (`100..599`) |
| `timeoutMs` | Number | `10000` | Probe deadline timeout in ms (`1000..60000`) |
| `isActive` | Boolean | `true` | Active/paused toggle |
| `lastCheckedAt` | Date | — | Timestamp of most recent completed check |
| `nextCheckAt` | Date | `Date.now` | Next scheduled check timestamp (with jitter) |
| `leaseOwner` | String | — | Active worker ID holding an execution lease |
| `leaseExpiresAt` | Date | — | Lease expiration timestamp (prevents overlap & enables crash recovery) |
| `failureThreshold` | Number | `2` | Consecutive failures required to confirm `DOWN` (`1..10`) |
| `recoveryThreshold` | Number | `2` | Consecutive successes required to confirm `UP` (`1..10`) |
| `consecutiveFailures` | Number | `0` | Current consecutive failure streak |
| `consecutiveSuccesses` | Number | `0` | Current consecutive success streak |
| `lastTransitionAt` | Date | — | Timestamp of last confirmed `UP`/`DOWN` status change |
| `lastErrorCategory` | Enum | — | Latest sanitized `ErrorCategory` |
| `lastResponseTimeMs` | Number | — | Latest measured latency in ms |
| `lastAlertedStatus` | Enum | — | Alert idempotency guard (`'UP'` or `'DOWN'`) |
| `lastAlertedAt` | Date | — | Timestamp of last dispatched transition alert |
| `totalChecks` | Number | `0` | O(1) cumulative check counter |
| `successfulChecks` | Number | `0` | O(1) cumulative successful check counter |
| `uptimePercentage` | Number | `100` | Sampled availability percentage (`0..100`) |
| `webhookUrl` | String | — | Optional SSRF-validated webhook URL |
| `alertEmail` | String | — | Optional alert email address |

**Indexes:**
- `{ isActive: 1, nextCheckAt: 1, leaseExpiresAt: 1 }` — accelerates due-monitor scheduling and atomic lease claims.

---

### `pinglogs` Collection ([PingLog.ts](https://github.com/vibhathkalsara99/uptime-monitor-infrastructure/blob/dev/backend/src/models/PingLog.ts))

| Field | Type | Default | Description |
|---|---|---|---|
| `monitorId` | ObjectId | Required | Reference to `Monitor._id` |
| `statusCode` | Number | — | Observed HTTP status code (omitted on network/DNS errors) |
| `responseTimeMs` | Number | Required | Monotonic probe latency in ms |
| `isUp` | Boolean | Required | Whether this individual check passed |
| `errorCategory` | Enum | `'NONE'` | Sanitized failure category (`TIMEOUT`, `DNS_ERROR`, `SSRF_BLOCKED`, etc.) |
| `errorMessage` | String | — | Sanitized failure summary |
| `startedAt` | Date | — | Probe start timestamp |
| `completedAt` | Date | — | Probe completion timestamp |
| `redirectCount` | Number | `0` | Number of HTTP redirects followed |
| `workerId` | String | — | Worker instance identity that executed the check |
| `timestamp` | Date | `Date.now` | Indexed completion timestamp for time-series queries |

**Indexes:**
- `{ monitorId: 1, timestamp: -1 }` — fast paginated per-monitor check history.
- Optional TTL index `pinglog_timestamp_ttl` on `{ timestamp: 1 }` created at worker startup when `PING_LOG_TTL_DAYS` is configured.
