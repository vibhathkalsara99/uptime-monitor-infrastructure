---
id: environment-variables
title: Environment Variables
sidebar_position: 3
---

# 🔑 Environment Variables

NexPulse validates all backend environment variables at startup in `backend/src/config/env.ts` (`loadEnvConfig`). Both `server.ts` and `worker.ts` share this validation and fail fast if any required setting is missing or unsafe.

## Backend (`backend/.env`)

Copy `backend/.env.example` to `backend/.env` before starting the API or worker.

| Variable | Required | Default / Example | Validation Rules & Description |
|---|---|---|---|
| `NODE_ENV` | No | `development` | One of `development`, `test`, `production`. |
| `PORT` | No | `5000` | Integer `1..65535`. Port the Express API listens on. |
| `MONGO_URI` | ✅ (dev/prod) | `mongodb://admin:secret@localhost:27017/uptime_monitor?authSource=admin` | Must start with `mongodb://` or `mongodb+srv://`. Optional only in `test`. |
| `MONGO_ROOT_USER` | No | `admin` | MongoDB root username used by `docker-compose.yml`. |
| `MONGO_ROOT_PASSWORD` | No | `secret` | MongoDB root password used by `docker-compose.yml`. |
| `CORS_ORIGIN` | ✅ (prod) | `http://localhost:5173` | Comma-separated explicit `http://` or `https://` origins. Wildcard `*` is rejected. Required in `production`. |
| `LOG_LEVEL` | No | `debug` (dev), `error` (test), `info` (prod) | One of `debug`, `info`, `warn`, `error`. |
| `SHUTDOWN_TIMEOUT_MS` | No | `10000` | Integer `1000..120000`. Max graceful shutdown wait for API and worker. |
| `SSRF_ALLOW_PRIVATE_TARGETS` | No | `false` | Boolean (`true`/`false`). **Rejected at startup in `production`.** Even when `true` in local dev, cloud metadata (`169.254.169.254`, `fd00:ec2::254`) remains unconditionally blocked. |
| `SSRF_ALLOWED_PORTS` | No | `80,443` | Comma-separated allowlist of target ports (`1..65535`). |
| `PROBE_MAX_REDIRECTS` | No | `5` | Integer `0..20`. Maximum redirect hops followed per check. |
| `PROBE_MAX_RESPONSE_BYTES` | No | `0` | Integer `0..1048576`. Max response body bytes read per probe (`0` checks status and headers only without downloading the body). |
| `PROBE_MAX_RETRIES` | No | `1` | Integer `0..3`. Retries strictly for transient transport errors (`TIMEOUT`, `DNS_ERROR`, `CONNECTION_ERROR`). |
| `PROBE_RETRY_BACKOFF_MS` | No | `1000` | Integer `100..30000`. Base backoff delay between transient retries. |
| `WORKER_MAX_CONCURRENCY` | No | `10` | Integer `1..100`. Max concurrent in-flight monitor checks per worker. |
| `SCHEDULER_TICK_MS` | No | `5000` | Integer `1000..60000`. How often the local scheduler polls MongoDB for due monitors. |
| `SCHEDULER_MAX_JITTER_MS` | No | `10000` | Integer `0..60000`. Maximum symmetric scheduling jitter (`±ms`). |
| `PING_LOG_TTL_DAYS` | No | *(unset)* | Optional integer `1..3650`. When set, worker creates a MongoDB TTL index on `PingLog.timestamp`. |
| `ALERT_EMAIL` | No | `ops@example.com` | Optional fallback alert email if a monitor does not set `alertEmail`. |

## Frontend (`frontend/.env`)

Copy `frontend/.env.example` to `frontend/.env` before starting the frontend.

| Variable | Required | Default / Example | Description |
|---|---|---|---|
| `VITE_API_URL` | No | `http://localhost:5000/api/monitors` | Full base URL of the Monitors REST API endpoint. |

:::caution
Never commit `.env` files to version control. Use `backend/.env.example` and `frontend/.env.example` as templates.
:::
