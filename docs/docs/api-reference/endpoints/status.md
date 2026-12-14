---
id: status
title: Status API
sidebar_position: 3
---

# 💚 Service Status Endpoints

Service health and readiness are exposed at the root health paths rather than `/api/status`:

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/health/live` | Process liveness probe (`200 OK`) |
| `GET` | `/health/ready` | Dependency readiness probe including MongoDB ping (`200 OK` or `503 Service Unavailable`) |
| `GET` | `/health` | Backward-compatible basic health check (`200 OK`) |

See [Health Checks API](/api-reference/endpoints/health-checks) for full response schemas and examples.
