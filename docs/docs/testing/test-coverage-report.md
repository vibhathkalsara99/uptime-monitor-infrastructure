---
id: test-coverage-report
title: Coverage Report
sidebar_position: 1
---

# 📊 Test Coverage & Quality Gates

Both `backend/` and `frontend/` enforce automated coverage thresholds and expose a single reproducible **`npm run qa`** quality gate command.

## Reproducible QA Commands

```bash
# Backend full QA gate (format check + type-check + lint + build + Jest coverage)
cd backend && npm run qa

# Frontend full QA gate (format check + type-check + lint + build + Vitest v8 coverage)
cd frontend && npm run qa
```

## Verified Phase 4 Coverage Baseline

| Package | Suites / Tests | Statements | Branches | Functions | Lines | Enforced Minimums |
|---|---|---|---|---|---|---|
| **Backend** (`jest.config.js`) | 12 suites / 104 tests | **84.98%** | **74.55%** | **82.35%** | **84.58%** | Stmts ≥80%, Branches ≥70%, Funcs ≥75%, Lines ≥80% |
| **Frontend** (`vite.config.ts`) | 8 suites / 38 tests | **87.56%** | **82.20%** | **79.38%** | **87.53%** | Stmts ≥80%, Branches ≥75%, Funcs ≥75%, Lines ≥80% |

Any regression below these thresholds automatically fails `npm run test:coverage` and `npm run qa` with a non-zero exit code.
