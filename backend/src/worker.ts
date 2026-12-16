import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import { connectDatabase, disconnectDatabase } from './config/database';
import { loadEnvConfig } from './config/env';
import { ensurePingLogRetentionIndex } from './models/PingLog';
import { LocalJobDispatcher, type CheckDispatcher } from './monitoring/jobDispatcher';
import { createMonitorJobProcessor } from './monitoring/resultProcessor';
import { computeLeaseDurationMs, MonitoringScheduler } from './monitoring/scheduler';
import { createLogger, type Logger } from './utils/logger';

export const DEFAULT_WORKER_HEARTBEAT_FILE = '/tmp/nexpulse-worker-heartbeat';

export const writeWorkerHeartbeat = (filePath: string, workerId: string, log?: Logger): boolean => {
  try {
    const payload = JSON.stringify({
      workerId,
      timestamp: new Date().toISOString(),
    });
    fs.writeFileSync(filePath, payload, { encoding: 'utf8' });
    return true;
  } catch (error: unknown) {
    log?.warn('Failed to write worker heartbeat file', { filePath, workerId, error });
    return false;
  }
};

export const clearWorkerHeartbeat = (filePath: string): void => {
  try {
    fs.unlinkSync(filePath);
  } catch {
    // Ignore missing or already-removed heartbeat file
  }
};

export const isWorkerHeartbeatFresh = (
  filePath: string,
  maxAgeMs: number,
  nowMs: number = Date.now(),
): boolean => {
  try {
    const stats = fs.statSync(filePath);
    return nowMs - stats.mtimeMs <= maxAgeMs;
  } catch {
    return false;
  }
};

export interface WorkerShutdownDependencies {
  readonly stopScheduler: () => Promise<void>;
  readonly dispatcher: Pick<CheckDispatcher, 'drain'>;
  readonly disconnectDb: () => Promise<void>;
  readonly logger: Logger;
  readonly timeoutMs: number;
  readonly exit: (code: number) => void;
  readonly onShutdownComplete?: () => void;
}

const MAX_MONITOR_TIMEOUT_MS = 60_000;

export const createWorkerShutdownHandler = (
  deps: WorkerShutdownDependencies,
): ((signal: string) => Promise<void>) => {
  let isShuttingDown = false;

  return async (signal: string): Promise<void> => {
    if (isShuttingDown) {
      deps.logger.warn('Worker shutdown already in progress; ignoring duplicate signal', {
        signal,
      });
      return;
    }
    isShuttingDown = true;

    deps.logger.info('Monitoring worker graceful shutdown initiated', {
      signal,
      timeoutMs: deps.timeoutMs,
    });

    try {
      await deps.stopScheduler();
      await deps.dispatcher.drain(deps.timeoutMs);
      await deps.disconnectDb();
      deps.onShutdownComplete?.();

      deps.logger.info('Monitoring worker shutdown completed cleanly', { signal });
      deps.exit(0);
    } catch (error: unknown) {
      deps.logger.error('Error during monitoring worker shutdown', { signal, error });
      deps.exit(1);
    }
  };
};

export interface WorkerRuntime {
  readonly workerId: string;
  readonly scheduler: MonitoringScheduler;
  readonly dispatcher: LocalJobDispatcher;
  readonly shutdown: (signal: string) => Promise<void>;
}

export const startWorker = async (): Promise<WorkerRuntime> => {
  const bootstrapLogger = createLogger({ service: 'nexpulse-worker' });

  try {
    const config = loadEnvConfig(process.env);
    const workerLogger = createLogger({
      service: 'nexpulse-worker',
      minLevel: config.logLevel,
    });
    const workerId = `${os.hostname()}-${process.pid}-${randomUUID().slice(0, 8)}`;

    await connectDatabase(config.mongoUri);
    await ensurePingLogRetentionIndex(config.pingLogTtlDays);

    const processor = createMonitorJobProcessor({
      policy: {
        isProduction: config.isProduction,
        allowPrivateTargets: config.ssrfAllowPrivateTargets,
        allowedPorts: config.ssrfAllowedPorts,
      },
      maxRedirects: config.probeMaxRedirects,
      maxResponseBytes: config.probeMaxResponseBytes,
      maxRetries: config.probeMaxRetries,
      retryBackoffMs: config.probeRetryBackoffMs,
      maxJitterMs: config.schedulerMaxJitterMs,
      logger: workerLogger,
    });

    const dispatcher = new LocalJobDispatcher({
      maxConcurrency: config.workerMaxConcurrency,
      handler: processor,
      logger: workerLogger,
    });

    const leaseDurationMs = computeLeaseDurationMs(
      MAX_MONITOR_TIMEOUT_MS,
      config.probeMaxRetries,
      config.probeRetryBackoffMs,
    );

    const heartbeatFile =
      process.env.WORKER_HEARTBEAT_FILE?.trim() || DEFAULT_WORKER_HEARTBEAT_FILE;

    const scheduler = new MonitoringScheduler({
      workerId,
      dispatcher,
      tickIntervalMs: config.schedulerTickMs,
      leaseDurationMs,
      logger: workerLogger,
      onTickSuccess: (): void => {
        writeWorkerHeartbeat(heartbeatFile, workerId, workerLogger);
      },
    });

    scheduler.start();
    writeWorkerHeartbeat(heartbeatFile, workerId, workerLogger);

    workerLogger.info('NexPulse monitoring worker started', {
      workerId,
      environment: config.nodeEnv,
      maxConcurrency: config.workerMaxConcurrency,
      tickIntervalMs: config.schedulerTickMs,
      ssrfAllowPrivateTargets: config.ssrfAllowPrivateTargets,
    });

    const shutdown = createWorkerShutdownHandler({
      stopScheduler: () => scheduler.stop(),
      dispatcher,
      disconnectDb: disconnectDatabase,
      logger: workerLogger,
      timeoutMs: config.shutdownTimeoutMs,
      onShutdownComplete: () => {
        clearWorkerHeartbeat(heartbeatFile);
      },
      exit: (code: number) => {
        process.exit(code);
      },
    });

    process.on('SIGINT', () => {
      void shutdown('SIGINT');
    });
    process.on('SIGTERM', () => {
      void shutdown('SIGTERM');
    });

    return { workerId, scheduler, dispatcher, shutdown };
  } catch (error: unknown) {
    bootstrapLogger.error('Fatal monitoring worker startup error', { error });
    process.exit(1);
  }
};

if (process.env.NODE_ENV !== 'test') {
  void startWorker();
}
