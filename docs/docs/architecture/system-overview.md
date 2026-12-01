---
id: system-overview
title: System Overview
sidebar_position: 1
---

# 🏗️ System Overview (Phase 1 Baseline)

## High-Level Architecture

The Automated Server Uptime Monitor is a full-stack TypeScript application organized into **Frontend**, **Backend**, and **Database** layers.

```mermaid
graph TD
    User["User Browser"]
    FE["Frontend (React + TS + Vite :5173)"]
    BE["Backend API (Node + Express + TS :5000)"]
    Poller["In-Process Polling Engine (60s setInterval)"]
    Alerts["Alert Service (Webhook POST + Console Email)"]
    DB["MongoDB 7 (Docker :27017)"]
    Targets["Monitored Websites & APIs"]

    User -->|HTTP| FE
    FE -->|REST API JSON| BE
    BE -->|Mongoose ODM| DB
    Poller -->|Reads Monitors & Writes PingLogs| DB
    Poller -->|HTTP GET| Targets
    Poller -->|On UP/DOWN Transition| Alerts
```

## Component Responsibilities

| Component | Responsibility |
|---|---|
| **Frontend** | Renders the dashboard UI, auto-refreshes every 10s, manages monitor CRUD, pause/resume, search/filtering, theme toggle, and SLA log inspection. |
| **Backend API** | Exposes `/health` and `/api/monitors` REST endpoints, validates inputs, persists data via Mongoose, and hosts the current background polling engine. |
| **Polling Engine** | Scans active monitors every 60 seconds, performs HTTP `GET` checks with `AbortController` timeouts, stores `PingLog` entries, and updates uptime metrics. |
| **Alert Service** | Sends JSON webhook notifications on `UP <-> DOWN` transitions and logs simulated email alerts to stdout. |
| **Database (Docker Compose)** | Runs `mongo:7.0` (port `27017`) and `mongo-express` (port `8081`) for local development. |

## Known Limitations (Planned for Future Phases)

- Polling currently runs in-process via `setInterval`; future phases will decouple scheduling and execution using cloud-native AWS services (EventBridge Scheduler, SQS, EC2/ECR).
- Authentication/authorization, rate limiting, and SSRF protection are not yet implemented.
- Email alerting is currently simulated via console output.
- `PingLog` retention (TTL indexing) and structured observability (Prometheus/Grafana) are planned for later phases.

> See the [Architecture Decisions (ADR)](/adr/overview) section for foundational project decisions.
