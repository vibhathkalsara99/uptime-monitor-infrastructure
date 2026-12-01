---
id: ci-cd-pipeline
title: CI/CD Pipeline
sidebar_position: 4
---

# ⚙️ CI/CD Pipeline

## Current Workflows (Phase 1 Baseline)

### Deploy Documentation (`deploy-docs.yml`)
- **Location:** `.github/workflows/deploy-docs.yml`
- **Trigger:** Pushes to `dev` that modify files under `docs/**`, or manual `workflow_dispatch`.
- **Steps:**
  1. Checkout repository
  2. Setup Node.js `20` (with npm cache on `docs/package-lock.json`)
  3. Install documentation dependencies (`npm ci` in `docs/`)
  4. Build Docusaurus site (`npm run build` in `docs/`)
  5. Deploy `docs/build` to the `gh-pages` branch via `peaceiris/actions-gh-pages@v4`

## Planned Workflows (Future Phases)

Application CI (automated backend/frontend linting, type-checking, unit/integration testing, Docker image builds) and AWS CD pipelines are intentionally **not yet implemented** in Phase 1 and will be introduced in later phases.
