import { logger, type Logger } from '../utils/logger';
import type { MonitorCheckJob } from './types';

export type MonitorJobHandler = (job: MonitorCheckJob, signal: AbortSignal) => Promise<void>;

/**
 * Provider-independent job dispatch interface.
 * Phase 2 uses LocalJobDispatcher (in-memory bounded concurrency);
 * Phase 7 replaces this boundary with AWS SQS delivery without changing probe or state logic.
 */
export interface CheckDispatcher {
  dispatch(job: MonitorCheckJob): Promise<boolean>;
  getInFlightCount(): number;
  getAvailableSlots(): number;
  drain(timeoutMs?: number): Promise<void>;
  abortInFlight(): void;
}

export interface LocalJobDispatcherOptions {
  readonly maxConcurrency: number;
  readonly handler: MonitorJobHandler;
  readonly logger?: Logger;
}

export class LocalJobDispatcher implements CheckDispatcher {
  private readonly maxConcurrency: number;
  private readonly handler: MonitorJobHandler;
  private readonly log: Logger;
  private readonly activeMonitorIds = new Set<string>();
  private readonly inFlightPromises = new Set<Promise<void>>();
  private readonly shutdownController = new AbortController();
  private acceptingJobs = true;

  constructor(options: LocalJobDispatcherOptions) {
    this.maxConcurrency = Math.max(1, options.maxConcurrency);
    this.handler = options.handler;
    this.log = options.logger ?? logger;
  }

  public getInFlightCount(): number {
    return this.inFlightPromises.size;
  }

  public getAvailableSlots(): number {
    if (!this.acceptingJobs) {
      return 0;
    }
    return Math.max(0, this.maxConcurrency - this.inFlightPromises.size);
  }

  public dispatch(job: MonitorCheckJob): Promise<boolean> {
    if (!this.acceptingJobs) {
      return Promise.resolve(false);
    }

    if (this.inFlightPromises.size >= this.maxConcurrency) {
      return Promise.resolve(false);
    }

    if (this.activeMonitorIds.has(job.monitorId)) {
      return Promise.resolve(false);
    }

    this.activeMonitorIds.add(job.monitorId);

    const execute = async (): Promise<void> => {
      try {
        await this.handler(job, this.shutdownController.signal);
      } catch (error: unknown) {
        this.log.error('Unhandled error inside monitor job handler', {
          monitorId: job.monitorId,
          workerId: job.workerId,
          error,
        });
      } finally {
        this.activeMonitorIds.delete(job.monitorId);
      }
    };

    const taskPromise = execute().finally(() => {
      this.inFlightPromises.delete(taskPromise);
    });

    this.inFlightPromises.add(taskPromise);
    return Promise.resolve(true);
  }

  public abortInFlight(): void {
    this.acceptingJobs = false;
    if (!this.shutdownController.signal.aborted) {
      this.shutdownController.abort();
    }
  }

  public async drain(timeoutMs = 15000): Promise<void> {
    this.acceptingJobs = false;
    if (this.inFlightPromises.size === 0) {
      return;
    }

    const waitAll = Promise.allSettled(Array.from(this.inFlightPromises));
    let timer: NodeJS.Timeout | undefined;

    const timeoutPromise = new Promise<'timeout'>((resolve) => {
      timer = setTimeout(() => resolve('timeout'), timeoutMs);
      timer.unref();
    });

    const outcome = await Promise.race([waitAll.then(() => 'done' as const), timeoutPromise]);
    if (timer) {
      clearTimeout(timer);
    }

    if (outcome === 'timeout' && this.inFlightPromises.size > 0) {
      this.log.warn('Drain timeout exceeded; aborting remaining in-flight monitor checks', {
        remainingInFlight: this.inFlightPromises.size,
        timeoutMs,
      });
      this.abortInFlight();
      await Promise.allSettled(Array.from(this.inFlightPromises));
    }
  }
}
