---
id: dependency-audit
title: Dependency Audit
sidebar_position: 1
---

# 🛡️ Dependency Vulnerability Audit

Both `backend/` and `frontend/` provide a production-focused vulnerability audit script:

```bash
cd backend && npm run audit:prod    # npm audit --omit=dev --audit-level=high
cd frontend && npm run audit:prod   # npm audit --omit=dev --audit-level=high
```

## Phase 4 Audit Review Findings

- **Frontend (`npm run audit:prod`):** **0 vulnerabilities** in production runtime dependencies.
- **Backend cleanup:** Removed unused `morgan` and `@types/morgan` (replaced in Phase 1 by NexPulse's structured redacted JSON logger).
- **Tracked backend runtime advisories (deferred to Phase 11 coordinated upgrade):**
  - `npm audit --omit=dev` flags transitive updates under `express@4` (`body-parser`, `proxy-addr`, `qs`) and `mongoose@9` (`mongodb` driver).
  - *Verification note:* Testing an automated `npm audit fix` in Phase 4 revealed that the bumped `mongodb` driver version caused `MongooseServerSelectionError: Missing required sub-document 'driver'` under Jest's VM realm with `mongodb-memory-server`. Per disciplined dependency management, the lockfile was kept on the verified working version and coordinated `express`/`mongoose`/`mongodb-memory-server` upgrades are tracked for **Phase 11 (Security Hardening)**.
