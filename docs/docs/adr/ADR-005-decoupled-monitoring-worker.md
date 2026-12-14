---
id: ADR-005-decoupled-monitoring-worker
title: "ADR-005: Decoupled Monitoring Worker & Provider-Independent Scheduling"
sidebar_position: 6
---

# ADR-005: Decoupled Monitoring Worker & Provider-Independent Scheduling

## Status
Accepted (Phase 2)

## Context
In the initial prototype, HTTP polling ran inside the Express API server (`server.ts`) using an unbounded `setInterval` loop (`pollingService.ts`). Restarting or scaling the API interrupted or duplicated checks, slow network probes shared the API process lifecycle, and every tick loaded all active monitors into memory.

## Decision
1. **Separate runtime processes, single backend codebase:** Keep one `backend/` TypeScript project compiling two entry points — `server.ts` (API only) and `worker.ts` (monitoring engine only) — sharing Mongoose models, validated `env.ts`, `urlPolicy.ts`, and structured `logger.ts`.
2. **Separate Scheduling, Dispatching, and Probe Execution:**
   - `MonitoringScheduler` queries MongoDB using the indexed `{ isActive: 1, nextCheckAt: 1, leaseExpiresAt: 1 }` query and claims due monitors atomically with expiring leases.
   - `CheckDispatcher` (`LocalJobDispatcher` in Phase 2) bounds global concurrency (`WORKER_MAX_CONCURRENCY`) and drains in-flight jobs on graceful shutdown.
   - `executeHttpProbe()` is completely stateless and decoupled from MongoDB.
   - `ScheduleLifecycleHook` exposes monitor create/update/delete lifecycle callbacks (no-op locally).

## Alternatives Considered
- **Separate microservice repository:** Rejected — duplicates Mongoose schemas, types, and SSRF policy prematurely.
- **BullMQ + Redis now:** Rejected — adds Redis operational overhead locally and in AWS, only to be replaced by AWS EventBridge Scheduler + SQS in Phase 7.

## Consequences
- **Positive:** API restarts never disrupt probing; worker concurrency and crashes are isolated; expired MongoDB leases self-heal crashed workers; Phase 7 can swap in EventBridge Scheduler + SQS by implementing `ScheduleLifecycleHook` and replacing `MonitoringScheduler` + `LocalJobDispatcher` without rewriting probing, SSRF, or state transitions.
- **Trade-off:** Local development runs two backend terminals (`npm run dev` and `npm run dev:worker`) until Phase 5 Docker Compose orchestrates them automatically.

