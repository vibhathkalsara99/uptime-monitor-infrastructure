---
id: docker
title: Docker Guide
sidebar_position: 2
---

# 🐳 Docker Guide

## `docker-compose.yml` Overview

In the Phase 1 baseline, `docker-compose.yml` at the repository root spins up the local development database and admin UI:

- **`mongo`** (`mongo:7.0`, container `uptime_monitor_mongo`): Primary MongoDB database on port `27017` with persistent named volumes (`mongo_data`, `mongo_config`) and a `mongosh` healthcheck.
- **`mongo-express`** (`mongo-express:latest`, container `uptime_monitor_mongo_express`): Web-based MongoDB admin UI on `http://localhost:8081` (dev only, starts after `mongo` is healthy).

## Common Commands

```bash
# Start MongoDB and Mongo Express in the background
docker compose up -d

# Check container health and status
docker compose ps

# View MongoDB logs
docker compose logs -f mongo

# Stop and remove containers (preserves data volumes)
docker compose down

# Stop and remove containers AND volumes (wipes local DB data)
docker compose down -v
```
