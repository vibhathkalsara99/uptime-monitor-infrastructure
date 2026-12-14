export interface ScheduleMonitorDescriptor {
  readonly monitorId: string;
  readonly intervalMinutes: number;
  readonly isActive: boolean;
}

/**
 * Provider-independent lifecycle hook invoked when monitors are created, updated, or deleted.
 * Phase 2 uses a no-op local implementation (MongoDB scheduler reads nextCheckAt directly);
 * Phase 7 plugs in AWS EventBridge Scheduler create/update/delete synchronization here
 * without rewriting controllers or risking orphaned cloud schedules.
 */
export interface ScheduleLifecycleHook {
  readonly onMonitorCreated: (monitor: ScheduleMonitorDescriptor) => Promise<void>;
  readonly onMonitorUpdated: (monitor: ScheduleMonitorDescriptor) => Promise<void>;
  readonly onMonitorDeleted: (monitorId: string) => Promise<void>;
}

export const noopScheduleLifecycleHook: ScheduleLifecycleHook = {
  onMonitorCreated: (): Promise<void> => Promise.resolve(),
  onMonitorUpdated: (): Promise<void> => Promise.resolve(),
  onMonitorDeleted: (): Promise<void> => Promise.resolve(),
};

let activeHook: ScheduleLifecycleHook = noopScheduleLifecycleHook;

export const getScheduleLifecycleHook = (): ScheduleLifecycleHook => activeHook;

export const setScheduleLifecycleHook = (hook: ScheduleLifecycleHook): void => {
  activeHook = hook;
};

export const resetScheduleLifecycleHook = (): void => {
  activeHook = noopScheduleLifecycleHook;
};
