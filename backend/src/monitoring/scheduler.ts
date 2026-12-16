import { Monitor } from '../models';
import { logger, type Logger } from '../utils/logger';
import type { CheckDispatcher } from './jobDispatcher';

export interface MonitoringSchedulerOptions {
  readonly workerId: string;
  readonly dispatcher: CheckDispatcher;
  readonly tickIntervalMs: number;
  readonly leaseDurationMs: number;
  readonly logger?: Logger;
  readonly onTickSuccess?: (dispatched: number) => void;
}

/**
 * Computes a safe lease duration covering max probe timeout + retries + DB persistence buffer.
 */
export const computeLeaseDurationMs = (
  maxTimeoutMs: number,
  maxRetries: number,
  retryBackoffMs: number,
): number => {
  return Math.max(maxTimeoutMs * (maxRetries + 1) + retryBackoffMs * maxRetries + 15_000, 60_000);
};

/**
 * Provider-independent due-monitor scheduler.
 * Claims due monitors atomically using expiring MongoDB leases and hands them to a CheckDispatcher.
 */
export class MonitoringScheduler {
  private readonly workerId: string;
  private readonly dispatcher: CheckDispatcher;
  private readonly tickIntervalMs: number;
  private readonly leaseDurationMs: number;
  private readonly log: Logger;
  private readonly onTickSuccess: ((dispatched: number) => void) | undefined;
  private timer: NodeJS.Timeout | null = null;
  private isTicking = false;
  private isRunning = false;
  private activeTickPromise: Promise<number> | null = null;

  constructor(options: MonitoringSchedulerOptions) {
    this.workerId = options.workerId;
    this.dispatcher = options.dispatcher;
    this.tickIntervalMs = Math.max(100, options.tickIntervalMs);
    this.leaseDurationMs = Math.max(5000, options.leaseDurationMs);
    this.log = options.logger ?? logger;
    this.onTickSuccess = options.onTickSuccess;
  }

  public start(): void {
    if (this.isRunning) {
      return;
    }
    this.isRunning = true;

    this.log.info('Monitoring scheduler started', {
      workerId: this.workerId,
      tickIntervalMs: this.tickIntervalMs,
      leaseDurationMs: this.leaseDurationMs,
    });

    void this.tick();
    this.timer = setInterval(() => {
      void this.tick();
    }, this.tickIntervalMs);
    this.timer.unref();
  }

  public async stop(): Promise<void> {
    this.isRunning = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.activeTickPromise) {
      await this.activeTickPromise;
    }
    this.log.info('Monitoring scheduler stopped', { workerId: this.workerId });
  }

  /**
   * Claims up to available dispatcher slots of due, unleased (or lease-expired) monitors.
   * Returns the number of jobs dispatched during this tick.
   */
  public tick(now: Date = new Date()): Promise<number> {
    if (this.isTicking) {
      return Promise.resolve(0);
    }

    this.isTicking = true;
    const run = (async (): Promise<number> => {
      let dispatched = 0;
      try {
        const slots = this.dispatcher.getAvailableSlots();
        if (slots <= 0) {
          this.onTickSuccess?.(0);
          return 0;
        }

        const leaseExpiresAt = new Date(now.getTime() + this.leaseDurationMs);

        for (let i = 0; i < slots; i += 1) {
          if (this.dispatcher.getAvailableSlots() <= 0) {
            break;
          }

          const claimed = await Monitor.findOneAndUpdate(
            {
              isActive: true,
              $and: [
                {
                  $or: [{ nextCheckAt: { $lte: now } }, { nextCheckAt: { $exists: false } }],
                },
                {
                  $or: [
                    { leaseExpiresAt: { $exists: false } },
                    { leaseExpiresAt: null },
                    { leaseExpiresAt: { $lte: now } },
                  ],
                },
              ],
            },
            {
              $set: {
                leaseOwner: this.workerId,
                leaseExpiresAt,
              },
            },
            {
              sort: { nextCheckAt: 1 },
              returnDocument: 'after',
            },
          );

          if (!claimed) {
            break;
          }

          const accepted = await this.dispatcher.dispatch({
            monitorId: claimed._id.toString(),
            scheduledFor: claimed.nextCheckAt ?? now,
            workerId: this.workerId,
            attempt: 1,
          });

          if (!accepted) {
            await Monitor.updateOne(
              { _id: claimed._id, leaseOwner: this.workerId },
              { $unset: { leaseOwner: '', leaseExpiresAt: '' } },
            );
            break;
          }

          dispatched += 1;
        }
        this.onTickSuccess?.(dispatched);
      } catch (err: unknown) {
        this.log.error('Error during scheduler tick', {
          workerId: this.workerId,
          error: err,
        });
      } finally {
        this.isTicking = false;
        this.activeTickPromise = null;
      }
      return dispatched;
    })();

    this.activeTickPromise = run;
    return run;
  }
}
