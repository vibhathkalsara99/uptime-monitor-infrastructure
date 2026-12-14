---
id: environment-variables
title: Environment Variables
sidebar_position: 3
---

# 🔑 Environment Variables

NexPulse validates all backend environment variables at startup in `backend/src/config/env.ts` (`loadEnvConfig`). If any required variable is missing or invalid, the server fails fast and lists all configuration errors together.

## Backend (`backend/.env`)

Copy `backend/.env.example` to `backend/.env` before starting the backend.

| Variable | Required | Default / Example | Validation Rules & Description |
|---|---|---|---|
| `NODE_ENV` | No | `development` | One of `development`, `test`, `production`. |
| `PORT` | No | `5000` | Integer `1..65535`. Port the Express API listens on. |
| `MONGO_URI` | ✅ (dev/prod) | `mongodb://admin:secret@localhost:27017/uptime_monitor?authSource=admin` | Must start with `mongodb://` or `mongodb+srv://`. Optional only in `test` (uses `mongodb-memory-server`). |
| `MONGO_ROOT_USER` | No | `admin` | MongoDB root username used by `docker-compose.yml`. |
| `MONGO_ROOT_PASSWORD` | No | `secret` | MongoDB root password used by `docker-compose.yml`. |
| `CORS_ORIGIN` | ✅ (prod) | `http://localhost:5173` | Comma-separated list of explicit `http://` or `https://` origins (no path/query/hash). Wildcard `*` is rejected. Defaults to `http://localhost:5173` in dev/test; required in `production`. |
| `LOG_LEVEL` | No | `debug` (dev), `error` (test), `info` (prod) | One of `debug`, `info`, `warn`, `error`. |
| `SHUTDOWN_TIMEOUT_MS` | No | `10000` | Integer `1000..120000`. Maximum wait before forcing exit during `SIGINT`/`SIGTERM` graceful shutdown. |
| `ALERT_EMAIL` | No | `ops@example.com` | Optional fallback alert email if a monitor does not set `alertEmail`. |

## Frontend (`frontend/.env`)

Copy `frontend/.env.example` to `frontend/.env` before starting the frontend.

| Variable | Required | Default / Example | Description |
|---|---|---|---|
| `VITE_API_URL` | No | `http://localhost:5000/api/monitors` | Full base URL of the Monitors REST API endpoint. |

:::caution
Never commit `.env` files to version control. Use `backend/.env.example` and `frontend/.env.example` as templates.
:::
