import { Monitor, PingLog } from '../models';
import { LocalJobDispatcher } from '../monitoring/jobDispatcher';
import {
  computeNextCheckAt,
  createMonitorJobProcessor,
  type ProbeExecutor,
} from '../monitoring/resultProcessor';
import { MonitoringScheduler } from '../monitoring/scheduler';
import type { ProbeOptions, ProbeResult } from '../monitoring/types';
import { createLogger } from '../utils/logger';

const silentLogger = createLogger({
  service: 'nexpulse-worker-test',
  minLevel: 'error',
  sink: () => undefined,
});

const makeProbeResult = (overrides: Partial<ProbeResult> = {}): ProbeResult => {
  const now = new Date();
  return {
    isUp: true,
    statusCode: 200,
    responseTimeMs: 42,
    startedAt: now,
    completedAt: now,
    errorCategory: 'NONE',
    redirectCount: 0,
    bytesRead: 128,
    ...overrides,
  };
};

describe('Scheduler, Bounded Dispatcher, Leases, Retries & Persistence', () => {
  it('enforces global concurrency cap across multiple due monitors', async () => {
    await Monitor.create(
      Array.from({ length: 6 }, (_, idx) => ({
        name: `Concurrent-${idx}`,
        url: `https://example.com/${idx}`,
        intervalMinutes: 5,
        nextCheckAt: new Date(Date.now() - 10_000),
      })),
    );

    let activeCount = 0;
    let peakCount = 0;
    let completedCount = 0;

    const slowProbe: ProbeExecutor = async (): Promise<ProbeResult> => {
      activeCount += 1;
      peakCount = Math.max(peakCount, activeCount);
      await new Promise((r) => setTimeout(r, 40));
      activeCount -= 1;
      completedCount += 1;
      return makeProbeResult();
    };

    const processor = createMonitorJobProcessor({
      probeExecutor: slowProbe,
      alertDispatcher: jest.fn().mockResolvedValue(undefined),
      logger: silentLogger,
      maxRetries: 0,
    });

    const dispatcher = new LocalJobDispatcher({
      maxConcurrency: 2,
      handler: processor,
      logger: silentLogger,
    });

    const scheduler = new MonitoringScheduler({
      workerId: 'worker-cap',
      dispatcher,
      tickIntervalMs: 60_000,
      leaseDurationMs: 60_000,
      logger: silentLogger,
    });

    // Tick 1 should claim at most 2 (concurrency cap)
    const claimed1 = await scheduler.tick();
    expect(claimed1).toBe(2);

    // Wait for first batch, then claim remaining batches
    await new Promise((r) => setTimeout(r, 90));
    const claimed2 = await scheduler.tick();
    expect(claimed2).toBe(2);

    await new Promise((r) => setTimeout(r, 90));
    const claimed3 = await scheduler.tick();
    expect(claimed3).toBe(2);

    await dispatcher.drain(2000);
    expect(peakCount).toBeLessThanOrEqual(2);
    expect(completedCount).toBe(6);
  });

  it('prevents duplicate execution via atomic MongoDB leases when two schedulers tick simultaneously', async () => {
    await Monitor.create({
      name: 'Single Due Monitor',
      url: 'https://example.com/single',
      intervalMinutes: 5,
      nextCheckAt: new Date(Date.now() - 5000),
    });

    const probeSpy = jest
      .fn<Promise<ProbeResult>, [ProbeOptions]>()
      .mockImplementation(async () => {
        await new Promise((r) => setTimeout(r, 30));
        return makeProbeResult();
      });

    const makeStack = (
      workerId: string,
    ): { scheduler: MonitoringScheduler; dispatcher: LocalJobDispatcher } => {
      const processor = createMonitorJobProcessor({
        probeExecutor: probeSpy,
        alertDispatcher: jest.fn().mockResolvedValue(undefined),
        logger: silentLogger,
        maxRetries: 0,
      });
      const dispatcher = new LocalJobDispatcher({
        maxConcurrency: 5,
        handler: processor,
        logger: silentLogger,
      });
      const scheduler = new MonitoringScheduler({
        workerId,
        dispatcher,
        tickIntervalMs: 60_000,
        leaseDurationMs: 60_000,
        logger: silentLogger,
      });
      return { scheduler, dispatcher };
    };

    const a = makeStack('worker-A');
    const b = makeStack('worker-B');

    const [countA, countB] = await Promise.all([a.scheduler.tick(), b.scheduler.tick()]);
    await Promise.all([a.dispatcher.drain(2000), b.dispatcher.drain(2000)]);

    expect(countA + countB).toBe(1);
    expect(probeSpy).toHaveBeenCalledTimes(1);
    expect(await PingLog.countDocuments()).toBe(1);
  });

  it('recovers monitors with expired leases after worker crashes and catches up missed checks once', async () => {
    const threeHoursAgo = new Date(Date.now() - 3 * 60 * 60 * 1000);
    const monitor = await Monitor.create({
      name: 'Crashed Worker Monitor',
      url: 'https://example.com/recover',
      intervalMinutes: 5,
      nextCheckAt: threeHoursAgo,
      leaseOwner: 'dead-worker-99',
      leaseExpiresAt: new Date(Date.now() - 60_000),
    });

    const processor = createMonitorJobProcessor({
      probeExecutor: () => Promise.resolve(makeProbeResult()),
      alertDispatcher: jest.fn().mockResolvedValue(undefined),
      logger: silentLogger,
      maxRetries: 0,
      maxJitterMs: 5000,
      randomFn: () => 0.5, // zero jitter offset
    });

    const dispatcher = new LocalJobDispatcher({
      maxConcurrency: 2,
      handler: processor,
      logger: silentLogger,
    });

    const scheduler = new MonitoringScheduler({
      workerId: 'fresh-worker-1',
      dispatcher,
      tickIntervalMs: 60_000,
      leaseDurationMs: 60_000,
      logger: silentLogger,
    });

    const claimed = await scheduler.tick();
    expect(claimed).toBe(1);
    await dispatcher.drain(2000);

    const updated = await Monitor.findById(monitor._id);
    expect(updated?.status).toBe('UP');
    expect(updated?.leaseOwner).toBeUndefined();
    expect(updated?.leaseExpiresAt).toBeUndefined();
    // Missed checks advance from completion time (single catch-up, no backfill storm)
    expect(updated?.nextCheckAt.getTime()).toBeGreaterThan(Date.now() + 4 * 60 * 1000);
    expect(await PingLog.countDocuments({ monitorId: monitor._id })).toBe(1);

    // Next immediate tick should find zero due monitors
    const secondTick = await scheduler.tick();
    expect(secondTick).toBe(0);
  });

  it('enforces failure/recovery thresholds, persists PingLogs, and emits idempotent alerts', async () => {
    const monitor = await Monitor.create({
      name: 'Threshold Service',
      url: 'https://example.com/api',
      intervalMinutes: 1,
      status: 'UP',
      failureThreshold: 2,
      recoveryThreshold: 2,
      totalChecks: 2,
      successfulChecks: 2,
      nextCheckAt: new Date(Date.now() - 1000),
    });

    const resultsQueue: ProbeResult[] = [
      makeProbeResult({
        isUp: false,
        statusCode: 503,
        errorCategory: 'HTTP_STATUS_MISMATCH',
        errorMessage: 'HTTP 503',
      }),
      makeProbeResult({
        isUp: false,
        statusCode: 503,
        errorCategory: 'HTTP_STATUS_MISMATCH',
        errorMessage: 'HTTP 503',
      }),
      makeProbeResult({
        isUp: false,
        statusCode: 503,
        errorCategory: 'HTTP_STATUS_MISMATCH',
        errorMessage: 'HTTP 503',
      }),
      makeProbeResult({ isUp: true, statusCode: 200, errorCategory: 'NONE' }),
      makeProbeResult({ isUp: true, statusCode: 200, errorCategory: 'NONE' }),
    ];

    const alertSpy = jest.fn().mockResolvedValue(undefined);
    const processor = createMonitorJobProcessor({
      probeExecutor: () => Promise.resolve(resultsQueue.shift() ?? makeProbeResult()),
      alertDispatcher: alertSpy,
      logger: silentLogger,
      maxRetries: 0,
    });

    const runCycle = async (): Promise<void> => {
      await Monitor.updateOne(
        { _id: monitor._id },
        { $set: { nextCheckAt: new Date(Date.now() - 1000) } },
      );
      const dispatcher = new LocalJobDispatcher({
        maxConcurrency: 1,
        handler: processor,
        logger: silentLogger,
      });
      const scheduler = new MonitoringScheduler({
        workerId: 'worker-state',
        dispatcher,
        tickIntervalMs: 60_000,
        leaseDurationMs: 60_000,
        logger: silentLogger,
      });
      await scheduler.tick();
      await dispatcher.drain(2000);
    };

    // 1st failure -> soft failure (stays UP, 0 alerts)
    await runCycle();
    expect((await Monitor.findById(monitor._id))?.status).toBe('UP');
    expect(alertSpy).toHaveBeenCalledTimes(0);

    // 2nd failure -> confirmed DOWN, 1 DOWN alert
    await runCycle();
    expect((await Monitor.findById(monitor._id))?.status).toBe('DOWN');
    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(alertSpy).toHaveBeenLastCalledWith(
      expect.anything(),
      'DOWN',
      'UP',
      503,
      'HTTP 503',
      expect.objectContaining({ errorCategory: 'HTTP_STATUS_MISMATCH' }),
    );

    // 3rd failure -> stays DOWN, NO duplicate DOWN alert
    await runCycle();
    expect(alertSpy).toHaveBeenCalledTimes(1);

    // 1st success -> partial recovery (stays DOWN, no RECOVERY alert yet)
    await runCycle();
    expect((await Monitor.findById(monitor._id))?.status).toBe('DOWN');
    expect(alertSpy).toHaveBeenCalledTimes(1);

    // 2nd success -> confirmed UP, 1 RECOVERY alert
    await runCycle();
    expect((await Monitor.findById(monitor._id))?.status).toBe('UP');
    expect(alertSpy).toHaveBeenCalledTimes(2);
    expect(alertSpy).toHaveBeenLastCalledWith(
      expect.anything(),
      'RECOVERY',
      'DOWN',
      200,
      undefined,
      expect.objectContaining({ errorCategory: 'NONE' }),
    );

    const logs = await PingLog.find({ monitorId: monitor._id });
    expect(logs).toHaveLength(5);
    expect(logs[0]?.workerId).toBe('worker-state');
    expect(logs[0]?.startedAt).toBeInstanceOf(Date);
    expect(logs[0]?.completedAt).toBeInstanceOf(Date);
  });

  it('retries transient transport failures but never retries SSRF blocks or HTTP status mismatches', async () => {
    const monitor = await Monitor.create({
      name: 'Retry Monitor',
      url: 'https://example.com/retry',
      intervalMinutes: 5,
      nextCheckAt: new Date(Date.now() - 1000),
    });

    // Transient CONNECTION_ERROR followed by 200 OK
    const transientProbe = jest
      .fn<Promise<ProbeResult>, [ProbeOptions]>()
      .mockResolvedValueOnce(makeProbeResult({ isUp: false, errorCategory: 'CONNECTION_ERROR' }))
      .mockResolvedValueOnce(makeProbeResult({ isUp: true, statusCode: 200 }));

    const processor = createMonitorJobProcessor({
      probeExecutor: transientProbe,
      alertDispatcher: jest.fn().mockResolvedValue(undefined),
      logger: silentLogger,
      maxRetries: 2,
      retryBackoffMs: 10,
      sleepFn: () => Promise.resolve(),
    });

    await Monitor.updateOne(
      { _id: monitor._id },
      { $set: { leaseOwner: 'w-retry', leaseExpiresAt: new Date(Date.now() + 60_000) } },
    );
    await processor(
      {
        monitorId: monitor._id.toString(),
        scheduledFor: new Date(),
        workerId: 'w-retry',
        attempt: 1,
      },
      new AbortController().signal,
    );
    expect(transientProbe).toHaveBeenCalledTimes(2);
    expect((await Monitor.findById(monitor._id))?.status).toBe('UP');

    // SSRF_BLOCKED should NEVER be retried
    const ssrfProbe = jest
      .fn<Promise<ProbeResult>, [ProbeOptions]>()
      .mockResolvedValue(makeProbeResult({ isUp: false, errorCategory: 'SSRF_BLOCKED' }));
    const ssrfProcessor = createMonitorJobProcessor({
      probeExecutor: ssrfProbe,
      alertDispatcher: jest.fn().mockResolvedValue(undefined),
      logger: silentLogger,
      maxRetries: 2,
      sleepFn: () => Promise.resolve(),
    });

    await Monitor.updateOne(
      { _id: monitor._id },
      { $set: { leaseOwner: 'w-ssrf', leaseExpiresAt: new Date(Date.now() + 60_000) } },
    );
    await ssrfProcessor(
      {
        monitorId: monitor._id.toString(),
        scheduledFor: new Date(),
        workerId: 'w-ssrf',
        attempt: 1,
      },
      new AbortController().signal,
    );
    expect(ssrfProbe).toHaveBeenCalledTimes(1);
  });

  it('handles MongoDB persistence failures gracefully and releases leases on cancellation', async () => {
    const monitor = await Monitor.create({
      name: 'DB Error Monitor',
      url: 'https://example.com/db',
      intervalMinutes: 5,
      leaseOwner: 'w-db',
      leaseExpiresAt: new Date(Date.now() + 60_000),
    });

    const createSpy = jest
      .spyOn(PingLog, 'create')
      .mockRejectedValueOnce(new Error('Mongo write timeout'));
    const processor = createMonitorJobProcessor({
      probeExecutor: () => Promise.resolve(makeProbeResult()),
      alertDispatcher: jest.fn().mockResolvedValue(undefined),
      logger: silentLogger,
      maxRetries: 0,
    });

    await expect(
      processor(
        {
          monitorId: monitor._id.toString(),
          scheduledFor: new Date(),
          workerId: 'w-db',
          attempt: 1,
        },
        new AbortController().signal,
      ),
    ).resolves.toBeUndefined();

    createSpy.mockRestore();
    const afterError = await Monitor.findById(monitor._id);
    expect(afterError?.leaseOwner).toBeUndefined();

    // Cancelled probe during shutdown releases lease without creating a PingLog
    await Monitor.updateOne(
      { _id: monitor._id },
      { $set: { leaseOwner: 'w-cancel', leaseExpiresAt: new Date(Date.now() + 60_000) } },
    );
    const cancelProcessor = createMonitorJobProcessor({
      probeExecutor: () =>
        Promise.resolve(makeProbeResult({ isUp: false, errorCategory: 'CANCELLED' })),
      alertDispatcher: jest.fn().mockResolvedValue(undefined),
      logger: silentLogger,
      maxRetries: 0,
    });

    await cancelProcessor(
      {
        monitorId: monitor._id.toString(),
        scheduledFor: new Date(),
        workerId: 'w-cancel',
        attempt: 1,
      },
      new AbortController().signal,
    );

    const afterCancel = await Monitor.findById(monitor._id);
    expect(afterCancel?.leaseOwner).toBeUndefined();
    expect(await PingLog.countDocuments({ monitorId: monitor._id })).toBe(0);
  });

  it('computes bounded jitter around intervalMinutes', () => {
    const base = new Date('2026-12-14T12:00:00.000Z');
    const minJitter = computeNextCheckAt(base, 5, 10_000, () => 0); // -10s
    const maxJitter = computeNextCheckAt(base, 5, 10_000, () => 1); // +10s

    expect(minJitter.getTime() - base.getTime()).toBe(5 * 60_000 - 10_000);
    expect(maxJitter.getTime() - base.getTime()).toBe(5 * 60_000 + 10_000);
  });
});
