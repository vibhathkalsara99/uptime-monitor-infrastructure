---
id: system-overview
title: System Overview
sidebar_position: 1
---

# 🏗️ System Overview (Phase 2 Architecture)

## High-Level Architecture

**NexPulse** separates HTTP API serving from background endpoint probing across two independent Node.js processes backed by MongoDB:

```mermaid
graph TD
    User["User Browser"]
    FE["Frontend SPA (React + TS + Vite :5173)"]
    API["API Server (backend/src/server.ts :5000)"]
    Worker["Monitoring Worker (backend/src/worker.ts)"]
    Sched["Scheduler + LocalJobDispatcher"]
    Probe["Pinned-IP SSRF-Safe HTTP Probe"]
    Alerts["Alert Service (SSRF-Safe Webhook + Console Email)"]
    DB["MongoDB 7 (Docker :27017)"]
    Targets["External Monitored Websites & APIs"]

    User -->|HTTP| FE
    FE -->|REST API JSON| API
    API -->|Validate URL + CRUD + Paginated Reads| DB
    Worker --> Sched
    Sched -->|Atomic Lease Claims| DB
    Sched -->|Bounded Concurrency| Probe
    Probe -->|Pinned-IP HTTP/HTTPS| Targets
    Worker -->|PingLog + Atomic State Update| DB
    Worker -->|Idempotent Transition Alerts| Alerts
```

## Component Responsibilities

| Component | Responsibility |
|---|---|
| **Frontend (`frontend/`)** | Dashboard for monitor CRUD, pause/resume, search/filtering, theme toggle, sampled availability summaries, and recorded check history with detection-delay visibility. |
| **API Server (`backend/src/server.ts`)** | Exposes `/health/live`, `/health/ready`, and `/api/monitors` endpoints with startup env validation, `X-Request-Id` tracing, structured redacted logs, explicit CORS allowlist, SSRF URL validation, pagination, and graceful shutdown. |
| **Monitoring Worker (`backend/src/worker.ts`)** | Runs independently from the API. Claims due monitors via expiring atomic MongoDB leases, executes pinned-IP HTTP checks with bounded concurrency and transient retries, evaluates consecutive failure/recovery thresholds, writes `PingLog` history, and dispatches idempotent alerts. |
| **Database (`docker-compose.yml`)** | Runs `mongo:7.0` (port `27017`) and `mongo-express` (port `8081`) for local development. |

## Monitoring Semantics

NexPulse performs **periodic scheduled HTTP checks**, not continuous or real-time monitoring:
- A monitor configured with a `5`-minute check interval, `failureThreshold = 2`, and `10s` timeout can take up to **~10 minutes + timeout** to confirm an outage.
- Availability percentages represent **sampled availability** based on recorded periodic checks.

## Planned Future Evolution

- **Phase 5:** Containerize frontend, backend API, and monitoring worker as separate multi-stage Docker images.
- **Phase 7:** Replace the local scheduler/dispatcher boundary (`MonitoringScheduler` + `LocalJobDispatcher` + `ScheduleLifecycleHook`) with **AWS EventBridge Scheduler + Amazon SQS + DLQ** while keeping `urlPolicy`, `httpProbe`, `stateTransition`, and `resultProcessor` unchanged.
- **Phase 11:** Pair application-level SSRF controls with AWS network-level egress restrictions (IMDSv2 hop limit = 1, VPC Security Group & NACL egress rules) plus user authentication and rate limiting.

> See [ADR-005](/adr/ADR-005-decoupled-monitoring-worker) and [ADR-006](/adr/ADR-006-ssrf-protection-and-pinned-ip-probing) for detailed design decisions.
