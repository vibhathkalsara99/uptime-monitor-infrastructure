---
id: frontend-architecture
title: Frontend Architecture
sidebar_position: 4
---

# 🎨 Frontend Architecture

## Technology Stack
- **React 18** — Component-based UI framework
- **TypeScript (strict)** — Static typing aligned with backend REST contracts
- **Vite 8** — Build tool and dev server
- **Native Fetch API (`services/api.ts`)** — Typed REST client with structured `ApiError` handling (zero HTTP client bloat)
- **Vitest + React Testing Library** — Unit & workflow smoke testing (7 suites, 34 tests)

## Folder Structure

```text
frontend/src/
├── App.tsx                       ← Root dashboard container (state, pagination, toasts, modals)
├── main.tsx                      ← React DOM entry point
├── index.css                     ← NexPulse Emerald dark/light design system + responsive & a11y rules
├── components/
│   ├── Navbar.tsx                ← Brand bar, scheduled-checks badge, theme toggle, refresh & add button
│   ├── SummaryBar.tsx            ← Global monitor counts & sampled availability cards
│   ├── MonitorCard.tsx           ← Endpoint status, interval, sampled availability, latency & actions
│   ├── AddEditModal.tsx          ← Accessible dialog for monitor CRUD + failure/recovery thresholds
│   ├── LogsModal.tsx             ← Check history table, SLA metrics, detection delay & pagination
│   ├── ResponseTimeChart.tsx     ← Accessible SVG response-time history visualization
│   ├── ConfirmModal.tsx          ← Accessible alertdialog replacing native window.confirm()
│   └── PaginationControls.tsx    ← Accessible Previous/Next pagination nav
├── services/api.ts               ← Typed REST client (ApiError, pagination, AbortSignal, non-JSON safety)
├── utils/dateTime.ts             ← formatDateTime, formatRelativeTime, formatLatency
├── types/monitor.ts              ← Shared TypeScript interfaces matching backend contracts
└── __tests__/                    ← Unit & dashboard workflow smoke tests
```

## Accessibility & Responsiveness

- **Keyboard navigation:** Skip-to-main-content link, `:focus-visible` outlines, `Escape` closes all modals, auto-focus on dialog open.
- **ARIA semantics:** `role="dialog"` / `role="alertdialog"`, `aria-modal="true"`, `aria-labelledby`, `htmlFor`/`id` form labels, `aria-label` on icon buttons, `aria-pressed` on filter/theme toggles, `role="status"` / `role="alert"` live feedback, and `<time dateTime=...>` timestamps.
- **Responsive layout:** Mobile breakpoints (`<= 768px`) for navbar, summary cards, form grids, and horizontally scrollable check-history tables.
