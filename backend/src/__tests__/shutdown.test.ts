import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import { createShutdownHandler } from '../server';
import { createLogger } from '../utils/logger';
import {
  clearWorkerHeartbeat,
  createWorkerShutdownHandler,
  isWorkerHeartbeatFresh,
  writeWorkerHeartbeat,
} from '../worker';

describe('Graceful Shutdown Lifecycle', () => {
  it('closes HTTP server, stops background work, disconnects DB, and exits with 0', async () => {
    const events: string[] = [];
    const exit = jest.fn();
    const fakeServer: Pick<Server, 'close'> = {
      close: (cb?: (err?: Error) => void) => {
        events.push('server.close');
        cb?.();
        return fakeServer as Server;
      },
    };

    const shutdown = createShutdownHandler({
      server: fakeServer,
      stopBackgroundWork: () => {
        events.push('stopBackgroundWork');
      },
      disconnectDb: () => {
        events.push('disconnectDb');
        return Promise.resolve();
      },
      logger: createLogger({ minLevel: 'error', sink: () => undefined }),
      timeoutMs: 5000,
      exit,
    });

    await shutdown('SIGTERM');

    expect(events).toEqual(['server.close', 'stopBackgroundWork', 'disconnectDb']);
    expect(exit).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(0);
  });

  it('ignores duplicate signals while shutdown is already running', async () => {
    const exit = jest.fn();
    const stopBackgroundWork = jest.fn();
    const disconnectDb = jest.fn().mockResolvedValue(undefined);
    let resolveClose: (() => void) | undefined;

    const fakeServer: Pick<Server, 'close'> = {
      close: (cb?: (err?: Error) => void) => {
        resolveClose = (): void => cb?.();
        return fakeServer as Server;
      },
    };

    const shutdown = createShutdownHandler({
      server: fakeServer,
      stopBackgroundWork,
      disconnectDb,
      logger: createLogger({ minLevel: 'error', sink: () => undefined }),
      timeoutMs: 5000,
      exit,
    });

    const first = shutdown('SIGINT');
    const second = shutdown('SIGTERM');
    resolveClose?.();
    await Promise.all([first, second]);

    expect(stopBackgroundWork).toHaveBeenCalledTimes(1);
    expect(disconnectDb).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(0);
  });

  it('exits with code 1 when database disconnect fails', async () => {
    const exit = jest.fn();
    const fakeServer: Pick<Server, 'close'> = {
      close: (cb?: (err?: Error) => void) => {
        cb?.();
        return fakeServer as Server;
      },
    };

    const shutdown = createShutdownHandler({
      server: fakeServer,
      stopBackgroundWork: () => undefined,
      disconnectDb: () => Promise.reject(new Error('DB disconnect failure')),
      logger: createLogger({ minLevel: 'error', sink: () => undefined }),
      timeoutMs: 5000,
      exit,
    });

    await shutdown('SIGTERM');

    expect(exit).toHaveBeenCalledWith(1);
  });

  it('forces exit with code 1 when shutdown exceeds timeoutMs', () => {
    jest.useFakeTimers();
    try {
      const exit = jest.fn();
      const hangingServer: Pick<Server, 'close'> = {
        close: () => hangingServer as Server,
      };

      const shutdown = createShutdownHandler({
        server: hangingServer,
        stopBackgroundWork: () => undefined,
        disconnectDb: () => Promise.resolve(),
        logger: createLogger({ minLevel: 'error', sink: () => undefined }),
        timeoutMs: 1000,
        exit,
      });

      void shutdown('SIGTERM');
      jest.advanceTimersByTime(1000);

      expect(exit).toHaveBeenCalledTimes(1);
      expect(exit).toHaveBeenCalledWith(1);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('Monitoring Worker Graceful Shutdown Lifecycle', () => {
  it('stops scheduler, drains in-flight probes, disconnects DB, and exits with 0', async () => {
    const events: string[] = [];
    const exit = jest.fn();

    const shutdown = createWorkerShutdownHandler({
      stopScheduler: () => {
        events.push('scheduler.stop');
        return Promise.resolve();
      },
      dispatcher: {
        drain: (timeoutMs?: number) => {
          events.push(`dispatcher.drain(${timeoutMs ?? 0})`);
          return Promise.resolve();
        },
      },
      disconnectDb: () => {
        events.push('disconnectDb');
        return Promise.resolve();
      },
      logger: createLogger({ minLevel: 'error', sink: () => undefined }),
      timeoutMs: 5000,
      exit,
    });

    await shutdown('SIGTERM');
    await shutdown('SIGINT'); // duplicate signal should be ignored

    expect(events).toEqual(['scheduler.stop', 'dispatcher.drain(5000)', 'disconnectDb']);
    expect(exit).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(0);
  });

  it('exits with code 1 if database disconnect fails during worker shutdown', async () => {
    const exit = jest.fn();
    const shutdown = createWorkerShutdownHandler({
      stopScheduler: () => Promise.resolve(),
      dispatcher: { drain: () => Promise.resolve() },
      disconnectDb: () => Promise.reject(new Error('DB close error')),
      logger: createLogger({ minLevel: 'error', sink: () => undefined }),
      timeoutMs: 5000,
      exit,
    });

    await shutdown('SIGTERM');
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('writes, validates freshness of, and clears the worker heartbeat file on shutdown', async () => {
    const heartbeatFile = path.join(os.tmpdir(), `nexpulse-worker-hb-test-${Date.now()}.json`);
    const exit = jest.fn();

    try {
      expect(isWorkerHeartbeatFresh(heartbeatFile, 30_000)).toBe(false);
      expect(writeWorkerHeartbeat(heartbeatFile, 'worker-test-1')).toBe(true);
      expect(isWorkerHeartbeatFresh(heartbeatFile, 30_000)).toBe(true);

      const content = JSON.parse(fs.readFileSync(heartbeatFile, 'utf8')) as {
        workerId: string;
        timestamp: string;
      };
      expect(content.workerId).toBe('worker-test-1');
      expect(Number.isNaN(Date.parse(content.timestamp))).toBe(false);

      // Simulate stale heartbeat far in the future
      expect(isWorkerHeartbeatFresh(heartbeatFile, 1000, Date.now() + 60_000)).toBe(false);

      const shutdown = createWorkerShutdownHandler({
        stopScheduler: () => Promise.resolve(),
        dispatcher: { drain: () => Promise.resolve() },
        disconnectDb: () => Promise.resolve(),
        logger: createLogger({ minLevel: 'error', sink: () => undefined }),
        timeoutMs: 5000,
        onShutdownComplete: () => clearWorkerHeartbeat(heartbeatFile),
        exit,
      });

      await shutdown('SIGTERM');
      expect(exit).toHaveBeenCalledWith(0);
      expect(fs.existsSync(heartbeatFile)).toBe(false);
    } finally {
      clearWorkerHeartbeat(heartbeatFile);
    }
  });
});
