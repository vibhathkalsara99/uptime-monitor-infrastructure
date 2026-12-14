import 'dotenv/config';
import type { Server } from 'node:http';
import { createApp } from './app';
import { connectDatabase, disconnectDatabase } from './config/database';
import { loadEnvConfig } from './config/env';
import { startPollingEngine, stopPollingEngine } from './services/pollingService';
import { logger, type Logger } from './utils/logger';

export interface ShutdownDependencies {
  readonly server: Pick<Server, 'close'>;
  readonly stopBackgroundWork: () => void | Promise<void>;
  readonly disconnectDb: () => Promise<void>;
  readonly logger: Logger;
  readonly timeoutMs: number;
  readonly exit: (code: number) => void;
}

const closeHttpServer = (server: Pick<Server, 'close'>): Promise<void> => {
  return new Promise((resolve, reject) => {
    server.close((err?: Error) => {
      if (err) {
        reject(err);
        return;
      }
      resolve();
    });
  });
};

export const createShutdownHandler = (
  deps: ShutdownDependencies,
): ((signal: string) => Promise<void>) => {
  let isShuttingDown = false;

  return async (signal: string): Promise<void> => {
    if (isShuttingDown) {
      deps.logger.warn('Shutdown already in progress; ignoring duplicate signal', { signal });
      return;
    }
    isShuttingDown = true;

    deps.logger.info('Graceful shutdown initiated', { signal, timeoutMs: deps.timeoutMs });

    let timedOut = false;
    const forceExitTimer = setTimeout(() => {
      timedOut = true;
      deps.logger.error('Graceful shutdown timed out; forcing process exit', {
        signal,
        timeoutMs: deps.timeoutMs,
      });
      deps.exit(1);
    }, deps.timeoutMs);
    forceExitTimer.unref();

    try {
      await closeHttpServer(deps.server);
      await deps.stopBackgroundWork();
      await deps.disconnectDb();

      clearTimeout(forceExitTimer);
      if (!timedOut) {
        deps.logger.info('Graceful shutdown completed cleanly', { signal });
        deps.exit(0);
      }
    } catch (error: unknown) {
      clearTimeout(forceExitTimer);
      if (!timedOut) {
        deps.logger.error('Error during graceful shutdown', { signal, error });
        deps.exit(1);
      }
    }
  };
};

export const startServer = async (): Promise<Server> => {
  try {
    const config = loadEnvConfig(process.env);
    await connectDatabase(config.mongoUri);

    // Start background polling engine after DB connection (moved to worker.ts in Phase 2)
    startPollingEngine();

    const app = createApp({ envConfig: config, logger });
    const server = app.listen(config.port, () => {
      logger.info('NexPulse API server started', {
        environment: config.nodeEnv,
        port: config.port,
        corsOrigins: config.corsOrigins,
      });
    });

    const handleShutdown = createShutdownHandler({
      server,
      stopBackgroundWork: stopPollingEngine,
      disconnectDb: disconnectDatabase,
      logger,
      timeoutMs: config.shutdownTimeoutMs,
      exit: (code: number) => {
        process.exit(code);
      },
    });

    process.on('SIGINT', () => {
      void handleShutdown('SIGINT');
    });
    process.on('SIGTERM', () => {
      void handleShutdown('SIGTERM');
    });

    return server;
  } catch (error: unknown) {
    logger.error('Fatal startup error', { error });
    process.exit(1);
  }
};

if (process.env.NODE_ENV !== 'test') {
  void startServer();
}
