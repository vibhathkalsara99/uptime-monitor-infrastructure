---
id: environment-variables
title: Environment Variables
sidebar_position: 3
---

# 🔑 Environment Variables

## Backend (`backend/.env`)

Copy `backend/.env.example` to `backend/.env` before starting the backend.

| Variable | Required | Default / Example | Description |
|---|---|---|---|
| `PORT` | No | `5000` | Port the Express API server listens on. |
| `NODE_ENV` | No | `development` | Runtime environment (`development`, `test`, `production`). |
| `MONGO_URI` | ✅ | `mongodb://admin:secret@localhost:27017/uptime_monitor?authSource=admin` | Full MongoDB connection URI used by Mongoose. |
| `MONGO_ROOT_USER` | No | `admin` | MongoDB root username used by `docker-compose.yml`. |
| `MONGO_ROOT_PASSWORD` | No | `secret` | MongoDB root password used by `docker-compose.yml`. |
| `CORS_ORIGIN` | No | `http://localhost:5173` (falls back to `*` if unset) | Allowed browser origin for CORS requests. |
| `ALERT_EMAIL` | No | `ops@example.com` | Optional fallback alert email if a monitor does not set `alertEmail`. |

## Frontend (`frontend/.env`)

Copy `frontend/.env.example` to `frontend/.env` before starting the frontend.

| Variable | Required | Default / Example | Description |
|---|---|---|---|
| `VITE_API_URL` | No | `http://localhost:5000/api/monitors` | Full base URL of the Monitors REST API endpoint. |

:::caution
Never commit `.env` files to version control. Use `backend/.env.example` and `frontend/.env.example` as templates.
:::
