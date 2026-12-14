import { Monitor, PingLog, type IMonitorDocument } from '../models';
import { dispatchAlert, type AlertType, type DispatchAlertOptions } from '../services/alertService';
import { logger, type Logger } from '../utils/logger';
import { executeHttpProbe } from './httpProbe';
import type { MonitorJobHandler } from './jobDispatcher';
import { evaluateMonitorTransition } from './stateTransition';
import {
  RETRIABLE_ERROR_CATEGORIES,
  type MonitorCheckJob,
  type ProbeOptions,
  type ProbeResult,
} from './types';
import { sanitizeUrlForLogs, type UrlPolicyOptions } from './urlPolicy';

export type ProbeExecutor = (options: ProbeOptions) => Promise<ProbeResult>;
export type AlertDispatcherFn = (
  monitor: IMonitorDocument,
  alertType: AlertType,
  previousStatus: string,
  statusCode?: number,
  errorMessage?: string,
  options?: DispatchAlertOptions,
) => Promise<void>;

export interface ResultProcessorOptions {
  readonly policy?: UrlPolicyOptions;
  readonly maxRedirects?: number;
  readonly maxResponseBytes?: number;
  readonly maxRetries?: number;
  readonly retryBackoffMs?: number;
  readonly maxJitterMs?: number;
  readonly probeExecutor?: ProbeExecutor;
  readonly alertDispatcher?: AlertDispatcherFn;
  readonly logger?: Logger;
  readonly randomFn?: () => number;
  readonly sleepFn?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

const defaultSleep = (ms: number, signal?: AbortSignal): Promise<void> => {
  return new Promise<void>((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }

    const onAbort = (): void => {
      clearTimeout(timer);
      resolve();
    };

    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);

    signal?.addEventListener('abort', onAbort, { once: true });
  });
};

/**
 * Calculates the next scheduled check timestamp from completion time (fixed-delay
 * catch-up-once semantics) with bounded symmetric jitter to avoid thundering herds.
 */
export const computeNextCheckAt = (
  completedAt: Date,
  intervalMinutes: number,
  maxJitterMs: number,
  randomFn: () => number = Math.random,
): Date => {
  const intervalMs = Math.max(1, intervalMinutes) * 60 * 1000;
  const jitterWindow = Math.min(Math.floor(intervalMs * 0.05), Math.max(0, maxJitterMs));
  const jitterOffset = jitterWindow > 0 ? Math.round((randomFn() * 2 - 1) * jitterWindow) : 0;
  const delayMs = Math.max(10_000, intervalMs + jitterOffset);
  return new Date(completedAt.getTime() + delayMs);
};

const releaseLeaseBestEffort = async (
  monitorId: string,
  workerId: string,
  log: Logger,
): Promise<void> => {
  try {
    await Monitor.updateOne(
      { _id: monitorId, leaseOwner: workerId },
      { $unset: { leaseOwner: '', leaseExpiresAt: '' } },
    );
  } catch (err: unknown) {
    log.error('Failed to release monitor lease', { monitorId, workerId, error: err });
  }
};

/**
 * Builds the job handler that executes HTTP probes with bounded transient retries,
 * persists PingLog records, atomically updates Monitor state & O(1) availability,
 * and dispatches idempotent outage/recovery alerts.
 */
export const createMonitorJobProcessor = (
  options: ResultProcessorOptions = {},
): MonitorJobHandler => {
  const probeExecutor = options.probeExecutor ?? executeHttpProbe;
  const alertDispatcher = options.alertDispatcher ?? dispatchAlert;
  const log = options.logger ?? logger;
  const maxRedirects = options.maxRedirects ?? 5;
  const maxResponseBytes = options.maxResponseBytes ?? 65536;
  const maxRetries = Math.max(0, options.maxRetries ?? 1);
  const retryBackoffMs = Math.max(0, options.retryBackoffMs ?? 1000);
  const maxJitterMs = Math.max(0, options.maxJitterMs ?? 10000);
  const randomFn = options.randomFn ?? Math.random;
  const sleepFn = options.sleepFn ?? defaultSleep;

  return async (job: MonitorCheckJob, signal: AbortSignal): Promise<void> => {
    let monitor: IMonitorDocument | null = null;
    try {
      monitor = await Monitor.findById(job.monitorId);
    } catch (err: unknown) {
      log.error('Failed to load monitor for check execution', {
        monitorId: job.monitorId,
        workerId: job.workerId,
        error: err,
      });
      return;
    }

    if (!monitor || !monitor.isActive) {
      await releaseLeaseBestEffort(job.monitorId, job.workerId, log);
      return;
    }

    // Execute probe with bounded retries strictly for transient transport errors
    let probeResult: ProbeResult | null = null;
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      const probeOptions: ProbeOptions = {
        url: monitor.url,
        expectedStatusCode: monitor.expectedStatusCode,
        timeoutMs: monitor.timeoutMs,
        maxRedirects,
        maxResponseBytes,
        signal,
        ...(options.policy ? { policy: options.policy } : {}),
      };

      probeResult = await probeExecutor(probeOptions);

      const canRetry =
        !probeResult.isUp &&
        attempt < maxRetries &&
        !signal.aborted &&
        RETRIABLE_ERROR_CATEGORIES.has(probeResult.errorCategory);

      if (!canRetry) {
        break;
      }

      const backoffDelay = Math.round(retryBackoffMs * (attempt + 1) * (0.8 + randomFn() * 0.4));
      log.debug('Retrying monitor probe after transient failure', {
        monitorId: job.monitorId,
        url: sanitizeUrlForLogs(monitor.url),
        attempt: attempt + 1,
        errorCategory: probeResult.errorCategory,
        backoffDelayMs: backoffDelay,
      });
      await sleepFn(backoffDelay, signal);
    }

    if (!probeResult) {
      await releaseLeaseBestEffort(job.monitorId, job.workerId, log);
      return;
    }

    // If cancelled due to worker shutdown, release lease cleanly without recording a false failure
    if (probeResult.errorCategory === 'CANCELLED') {
      log.info('Monitor probe cancelled during shutdown; releasing lease', {
        monitorId: job.monitorId,
        workerId: job.workerId,
      });
      await releaseLeaseBestEffort(job.monitorId, job.workerId, log);
      return;
    }

    try {
      // 1. Persist PingLog record
      const pingLogPayload: Record<string, unknown> = {
        monitorId: monitor._id,
        responseTimeMs: probeResult.responseTimeMs,
        isUp: probeResult.isUp,
        errorCategory: probeResult.errorCategory,
        startedAt: probeResult.startedAt,
        completedAt: probeResult.completedAt,
        redirectCount: probeResult.redirectCount,
        workerId: job.workerId,
        timestamp: probeResult.completedAt,
      };
      if (probeResult.statusCode !== undefined) {
        pingLogPayload.statusCode = probeResult.statusCode;
      }
      if (probeResult.errorMessage !== undefined) {
        pingLogPayload.errorMessage = probeResult.errorMessage;
      }

      await PingLog.create(pingLogPayload);

      // 2. Evaluate state transition & idempotent alert decision
      const transition = evaluateMonitorTransition(
        {
          status: monitor.status,
          failureThreshold: monitor.failureThreshold ?? 2,
          recoveryThreshold: monitor.recoveryThreshold ?? 2,
          consecutiveFailures: monitor.consecutiveFailures ?? 0,
          consecutiveSuccesses: monitor.consecutiveSuccesses ?? 0,
          totalChecks: monitor.totalChecks ?? 0,
          successfulChecks: monitor.successfulChecks ?? 0,
          ...(monitor.lastAlertedStatus !== undefined
            ? { lastAlertedStatus: monitor.lastAlertedStatus }
            : {}),
          ...(monitor.lastTransitionAt !== undefined
            ? { lastTransitionAt: monitor.lastTransitionAt }
            : {}),
        },
        probeResult.isUp,
        probeResult.completedAt,
      );

      const nextCheckAt = computeNextCheckAt(
        probeResult.completedAt,
        monitor.intervalMinutes,
        maxJitterMs,
        randomFn,
      );

      // 3. Atomic conditional update matching our active lease (prevents race/duplicate alerts)
      const updateSet: Record<string, unknown> = {
        status: transition.nextStatus,
        lastCheckedAt: probeResult.completedAt,
        nextCheckAt,
        consecutiveFailures: transition.consecutiveFailures,
        consecutiveSuccesses: transition.consecutiveSuccesses,
        totalChecks: transition.totalChecks,
        successfulChecks: transition.successfulChecks,
        uptimePercentage: transition.uptimePercentage,
        lastErrorCategory: probeResult.errorCategory,
        lastResponseTimeMs: probeResult.responseTimeMs,
      };

      if (transition.lastTransitionAt !== undefined) {
        updateSet.lastTransitionAt = transition.lastTransitionAt;
      }
      if (transition.nextAlertedStatus !== undefined) {
        updateSet.lastAlertedStatus = transition.nextAlertedStatus;
      }
      if (transition.alertToEmit !== null) {
        updateSet.lastAlertedAt = probeResult.completedAt;
      }

      const updatedMonitor = await Monitor.findOneAndUpdate(
        { _id: monitor._id, leaseOwner: job.workerId },
        {
          $set: updateSet,
          $unset: { leaseOwner: '', leaseExpiresAt: '' },
        },
        { returnDocument: 'after' },
      );

      if (!updatedMonitor) {
        log.warn('Monitor lease lost before state commit; skipping alert dispatch', {
          monitorId: job.monitorId,
          workerId: job.workerId,
        });
        return;
      }

      // 4. Emit idempotent alert only when our worker committed the transition
      if (transition.alertToEmit !== null) {
        await alertDispatcher(
          updatedMonitor,
          transition.alertToEmit,
          transition.previousStatus,
          probeResult.statusCode,
          probeResult.errorMessage,
          {
            ...(options.policy ? { policy: options.policy } : {}),
            logger: log,
            errorCategory: probeResult.errorCategory,
          },
        );
      }
    } catch (err: unknown) {
      log.error('Failed to persist monitor check result', {
        monitorId: job.monitorId,
        url: sanitizeUrlForLogs(monitor.url),
        workerId: job.workerId,
        error: err,
      });
      await releaseLeaseBestEffort(job.monitorId, job.workerId, log);
    }
  };
};
