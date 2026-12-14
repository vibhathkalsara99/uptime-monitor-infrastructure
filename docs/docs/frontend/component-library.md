---
id: component-library
title: Component Library
sidebar_position: 1
---

# 🧩 Component Library

All NexPulse UI components live in `frontend/src/components/` and follow the Emerald dark/light design system defined in `frontend/src/index.css`.

| Component | Purpose | Key Accessibility & UX Features |
|---|---|---|
| `Navbar` | Top navigation with NexPulse brand, scheduled-check badge, theme toggle, Refresh, and Add Monitor | `aria-pressed` on theme toggle, explicit `aria-label`s |
| `SummaryBar` | Four system-level KPI cards (Total Monitors, Operational, Active Outages, Sampled Availability) | Dynamic operational subtext matching actual counts (no hardcoded health claims) |
| `MonitorCard` | Per-endpoint status card (`UP`/`DOWN`/`PENDING`) | Relative `<time>` with full timestamp tooltip, detection-delay tooltip, latency & error-category pills, `aria-label`s on icon actions |
| `AddEditModal` | Create & edit monitor form (name, URL, interval, expected status, failure/recovery thresholds, timeout, webhook, email) | `role="dialog"`, `aria-modal`, `Escape` close, auto-focus, `htmlFor`/`id` labels, inline `[CODE]` error display |
| `LogsModal` | Per-monitor check history, sampled availability stats, detection delay, and pagination | Embeds `ResponseTimeChart` and `PaginationControls`, error alert with Retry, responsive table scroll |
| `ResponseTimeChart` | Chronological SVG bar chart of recent check latencies (up to 30 checks) | `role="img"` with min/avg/max `aria-label`, color-coded UP/DOWN bars, per-bar `<title>` tooltips |
| `ConfirmModal` | Destructive action confirmation dialog (monitor deletion) | `role="alertdialog"`, auto-focus on Cancel, `Escape` close, submitting disabled state |
| `PaginationControls` | Server-backed page navigation (`Previous` / `Next`) | `<nav aria-label>`, `aria-live="polite"` page indicator, hidden automatically when `totalPages <= 1` |
