---
id: project-charter
title: Project Charter
sidebar_position: 1
---

# 📋 Project Charter

## Project Name
**NexPulse** — Website Uptime Monitoring, Health Checks & Alerting

## Project Summary
NexPulse is a full-stack, cloud-ready uptime-monitoring platform that allows users to register websites and API endpoints, run scheduled periodic HTTP health checks via an isolated monitoring worker, measure response latency, store check history, calculate sampled availability, and trigger threshold-confirmed outage and recovery alerts.

## Author
**Vibhath Kalsara**

## Goals
- Evolve the existing full-stack TypeScript application into a secure, reliable, cloud-deployed platform while building practical Software Engineering and DevOps skills.
- Enforce strong backend engineering foundations (validated configuration, structured logging, operational health checks, SSRF protection, atomic scheduling leases, and automated tests).
- Progress cleanly from local development through Docker, AWS (EC2, ECR, EventBridge Scheduler, SQS, S3), GitHub Actions OIDC, Ansible, Prometheus/Grafana, and Terraform/OpenTofu.

## Scope

### In Scope
- Express + TypeScript REST API (`backend/src/server.ts`)
- Standalone Node.js Monitoring Worker (`backend/src/worker.ts`) with SSRF protection and provider-independent scheduling
- React + TypeScript + Vite dashboard (`frontend/`)
- MongoDB 7 persistence (`monitors` and `pinglogs` collections)
- Comprehensive automated unit & integration testing (Jest, Supertest, Vitest, Testing Library)
- Multi-stage Dockerization, AWS infrastructure, CI/CD, observability, backups, and IaC across roadmap phases 0–15
- Full Docusaurus documentation & Architecture Decision Records (this site)

### Key Constraints
| Constraint | Detail |
|---|---|
| Cloud Budget | Cost-controlled AWS architecture with Billing Budgets and alerts (no unnecessary NAT Gateways or premature EKS) |
| Monitoring Semantics | Periodic scheduled checks with honest sampled availability and detection-delay reporting |
| Team | Solo developer |
