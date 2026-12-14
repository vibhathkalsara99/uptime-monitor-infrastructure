import type { AlertedStatus, MonitorStatus } from '../models/Monitor';

export type AlertEventType = 'DOWN' | 'RECOVERY';

export interface MonitorTransitionInput {
  readonly status: MonitorStatus;
  readonly failureThreshold: number;
  readonly recoveryThreshold: number;
  readonly consecutiveFailures: number;
  readonly consecutiveSuccesses: number;
  readonly totalChecks: number;
  readonly successfulChecks: number;
  readonly lastAlertedStatus?: AlertedStatus;
  readonly lastTransitionAt?: Date;
}

export interface MonitorTransitionOutcome {
  readonly previousStatus: MonitorStatus;
  readonly nextStatus: MonitorStatus;
  readonly consecutiveFailures: number;
  readonly consecutiveSuccesses: number;
  readonly totalChecks: number;
  readonly successfulChecks: number;
  readonly uptimePercentage: number;
  readonly transitionOccurred: boolean;
  readonly lastTransitionAt?: Date;
  readonly alertToEmit: AlertEventType | null;
  readonly nextAlertedStatus?: AlertedStatus;
}

/**
 * Pure state-transition evaluator enforcing consecutive failure/recovery thresholds,
 * O(1) incremental sampled-availability calculation, and idempotent alert transitions.
 */
export const evaluateMonitorTransition = (
  current: MonitorTransitionInput,
  isUp: boolean,
  checkedAt: Date = new Date(),
): MonitorTransitionOutcome => {
  const failureThreshold = Math.max(1, Math.floor(current.failureThreshold || 2));
  const recoveryThreshold = Math.max(1, Math.floor(current.recoveryThreshold || 2));

  const totalChecks = Math.max(0, current.totalChecks) + 1;
  const successfulChecks = Math.max(0, current.successfulChecks) + (isUp ? 1 : 0);
  const uptimePercentage = Number.parseFloat(((successfulChecks / totalChecks) * 100).toFixed(2));

  const consecutiveSuccesses = isUp ? Math.max(0, current.consecutiveSuccesses) + 1 : 0;
  const consecutiveFailures = isUp ? 0 : Math.max(0, current.consecutiveFailures) + 1;

  let nextStatus: MonitorStatus = current.status;

  if (current.status === 'UNKNOWN') {
    if (isUp) {
      nextStatus = 'UP';
    } else if (consecutiveFailures >= failureThreshold) {
      nextStatus = 'DOWN';
    }
  } else if (current.status === 'UP') {
    if (!isUp && consecutiveFailures >= failureThreshold) {
      nextStatus = 'DOWN';
    }
  } else if (current.status === 'DOWN') {
    if (isUp && consecutiveSuccesses >= recoveryThreshold) {
      nextStatus = 'UP';
    }
  }

  const transitionOccurred = nextStatus !== current.status;
  const lastTransitionAt = transitionOccurred ? checkedAt : current.lastTransitionAt;

  let alertToEmit: AlertEventType | null = null;
  let nextAlertedStatus: AlertedStatus | undefined = current.lastAlertedStatus;

  if (nextStatus === 'DOWN' && current.lastAlertedStatus !== 'DOWN') {
    alertToEmit = 'DOWN';
    nextAlertedStatus = 'DOWN';
  } else if (nextStatus === 'UP' && current.lastAlertedStatus === 'DOWN') {
    alertToEmit = 'RECOVERY';
    nextAlertedStatus = 'UP';
  }

  return {
    previousStatus: current.status,
    nextStatus,
    consecutiveFailures,
    consecutiveSuccesses,
    totalChecks,
    successfulChecks,
    uptimePercentage,
    transitionOccurred,
    ...(lastTransitionAt !== undefined ? { lastTransitionAt } : {}),
    alertToEmit,
    ...(nextAlertedStatus !== undefined ? { nextAlertedStatus } : {}),
  };
};

