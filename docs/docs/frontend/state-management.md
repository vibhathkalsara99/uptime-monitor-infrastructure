---
id: state-management
title: State Management
sidebar_position: 1
---

# 🧠 State Management

NexPulse intentionally uses **local React state** (`useState`, `useEffect`, `useCallback`) inside `frontend/src/App.tsx` rather than introducing Redux or Zustand.

## State Ownership

| State Domain | Owner | Details |
|---|---|---|
| Monitor list, global `summary`, `pagination`, `page` | `App.tsx` | Loaded via `fetchMonitors({ page, limit: 12 })` on mount, page change, manual refresh, and 10-second silent auto-refresh |
| Search & status filter (`ALL`, `UP`, `DOWN`, `UNKNOWN`) | `App.tsx` | Client-side filtering on the current page |
| Modal state (`isAddModalOpen`, `editingMonitor`, `logsMonitor`, `deletingTarget`) | `App.tsx` | Controlled modals with keyboard `Escape` support |
| User feedback (`toast`, `error`, `loading`, `isRefreshing`, `isDeleting`) | `App.tsx` | Accessible `aria-live="polite"` toast notifications (auto-dismiss after 4.5s) and retryable error banners |
| Logs modal state (`logs`, `sla`, `pagination`, `page`, `loading`, `error`) | `LogsModal.tsx` | Scoped per opened monitor and reset to page 1 on monitor change |
| Theme preference (`dark` / `light`) | `App.tsx` + `localStorage` | Applied via `document.documentElement.setAttribute('data-theme', theme)` |
