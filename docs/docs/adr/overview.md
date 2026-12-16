---
id: overview
title: ADR Overview
sidebar_position: 1
---

# 📐 Architecture Decision Records (ADR)

## What is an ADR?
An **Architecture Decision Record** captures a significant architectural decision, the context behind it, and the consequences of choosing it. It creates a permanent, version-controlled record of *why* the system is built the way it is.

## ADR Index

| ADR | Title | Status |
|---|---|---|
| [ADR-001](/adr/ADR-001-monorepo-structure) | Monorepo Structure | ✅ Accepted |
| [ADR-002](/adr/ADR-002-tech-stack-selection) | Tech Stack Selection | ✅ Accepted |
| [ADR-003](/adr/ADR-003-mongodb-over-sql) | MongoDB over SQL | ✅ Accepted |
| [ADR-004](/adr/ADR-004-docker-for-local-db) | Docker for Local Database | ✅ Accepted |
| [ADR-005](/adr/ADR-005-decoupled-monitoring-worker) | Decoupled Monitoring Worker & Atomic Leases | ✅ Accepted |
| [ADR-006](/adr/ADR-006-ssrf-protection-and-pinned-ip-probing) | SSRF Protection & Pinned-IP HTTP Probing | ✅ Accepted |
| [ADR-007](/adr/ADR-007-containerization-and-compose-topology) | Multi-Stage Containerization & Segmented Compose Topology | ✅ Accepted |

## ADR Template
```markdown
## Status
[Proposed | Accepted | Deprecated | Superseded by ADR-XXX]

## Context
What is the situation that is driving this decision?

## Decision
What was decided?

## Consequences
What are the results of this decision? (positive and negative)
```
