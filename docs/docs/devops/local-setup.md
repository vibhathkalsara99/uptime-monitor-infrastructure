---
id: local-setup
title: Local Setup Guide
sidebar_position: 1
---

# 🖥️ Local Setup Guide

## Prerequisites

| Tool | Version | Install |
|---|---|---|
| Node.js | v20+ | [nodejs.org](https://nodejs.org) |
| npm | v9+ | Bundled with Node.js |
| Docker | Latest | [docker.com](https://docker.com) |
| Docker Compose | V2 | Bundled with Docker Desktop / Engine |
| Git | Latest | [git-scm.com](https://git-scm.com) |

## Step 1: Clone the Repository

```bash
git clone https://github.com/vibhathkalsara99/uptime-monitor-infrastructure.git
cd uptime-monitor-infrastructure
git checkout dev
```

## Step 2: Start the Database

```bash
docker compose up -d
```
This starts MongoDB (`localhost:27017`) and Mongo Express (`http://localhost:8081`).

## Step 3: Configure Environment Variables

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

## Step 4: Start the Backend

```bash
cd backend
npm ci
npm run dev
# API running at http://localhost:5000
```

## Step 5: Start the Frontend

```bash
cd frontend
npm ci
npm run dev
# Dashboard at http://localhost:5173
```
