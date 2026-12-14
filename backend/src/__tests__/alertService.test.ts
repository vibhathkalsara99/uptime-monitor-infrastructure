import http, { type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Monitor } from '../models/Monitor';
import { ensurePingLogRetentionIndex, PingLog } from '../models/PingLog';
import { dispatchAlert } from '../services/alertService';
import { createLogger } from '../utils/logger';

describe('Alert Service (SSRF-Safe Pinned-IP Webhooks & Email Simulation)', () => {
  let server: Server;
  let port: number;
  let receivedPayloads: Array<{ path: string; body: Record<string, unknown> }> = [];

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      const path = req.url ?? '/';
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        try {
          receivedPayloads.push({ path, body: JSON.parse(raw) as Record<string, unknown> });
        } catch {
          receivedPayloads.push({ path, body: {} });
        }

        if (path.startsWith('/ok')) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ received: true }));
          return;
        }

        if (path === '/fail') {
          res.writeHead(500, { 'Content-Type': 'text/plain' });
          res.end('webhook failure');
          return;
        }

        if (path === '/slow') {
          const timer = setTimeout(() => {
            if (!res.writableEnded) {
              res.writeHead(200);
              res.end('late');
            }
          }, 500);
          res.on('close', () => clearTimeout(timer));
          return;
        }

        res.writeHead(404);
        res.end();
      });
    });

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        port = (server.address() as AddressInfo).port;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => {
        if (err) {
          reject(err);
          return;
        }
        resolve();
      });
    });
  });

  beforeEach(() => {
    receivedPayloads = [];
  });

  const makeCapturingLogger = (): {
    logger: ReturnType<typeof createLogger>;
    lines: Array<Record<string, unknown>>;
  } => {
    const lines: Array<Record<string, unknown>> = [];
    const logger = createLogger({
      service: 'nexpulse-alert-test',
      minLevel: 'debug',
      sink: (serialized) => {
        lines.push(JSON.parse(serialized) as Record<string, unknown>);
      },
    });
    return { logger, lines };
  };

  it('delivers pinned-IP webhook alert on 200 OK and logs simulated email without leaking query secrets', async () => {
    const { logger, lines } = makeCapturingLogger();
    const monitor = await Monitor.create({
      name: 'Orders API',
      url: 'https://orders.example.com/health?secret=topsecret',
      status: 'DOWN',
      webhookUrl: `http://127.0.0.1:${port}/ok?token=webhooksecret`,
      alertEmail: 'oncall@example.com',
    });

    await dispatchAlert(monitor, 'DOWN', 'UP', 503, 'HTTP 503', {
      policy: { isProduction: false, allowPrivateTargets: true, allowedPorts: [port] },
      logger,
      errorCategory: 'HTTP_STATUS_MISMATCH',
    });

    expect(receivedPayloads).toHaveLength(1);
    expect(receivedPayloads[0]?.body.text).toContain('Orders API');
    expect(receivedPayloads[0]?.body.text).not.toContain('topsecret');

    const serializedAll = JSON.stringify(lines);
    expect(serializedAll).toContain('Webhook alert delivered');
    expect(serializedAll).toContain('Simulated email alert dispatched');
    expect(serializedAll).not.toContain('webhooksecret');
    expect(serializedAll).not.toContain('topsecret');
  });

  it('logs error on non-2xx webhook response and on webhook timeout', async () => {
    const { logger: failLog, lines: failLines } = makeCapturingLogger();
    const failMonitor = await Monitor.create({
      name: 'Fail Hook Monitor',
      url: 'https://example.com',
      status: 'UP',
      webhookUrl: `http://127.0.0.1:${port}/fail`,
    });

    await dispatchAlert(failMonitor, 'RECOVERY', 'DOWN', 200, undefined, {
      policy: { isProduction: false, allowPrivateTargets: true, allowedPorts: [port] },
      logger: failLog,
    });
    expect(JSON.stringify(failLines)).toContain('Webhook endpoint returned non-2xx status');

    const { logger: timeoutLog, lines: timeoutLines } = makeCapturingLogger();
    const slowMonitor = await Monitor.create({
      name: 'Slow Hook Monitor',
      url: 'https://example.com',
      status: 'DOWN',
      webhookUrl: `http://127.0.0.1:${port}/slow`,
    });

    await dispatchAlert(slowMonitor, 'DOWN', 'UP', undefined, 'Timeout', {
      policy: { isProduction: false, allowPrivateTargets: true, allowedPorts: [port] },
      logger: timeoutLog,
      timeoutMs: 80,
    });
    expect(JSON.stringify(timeoutLines)).toContain('Failed to deliver webhook alert');
  });

  it('blocks SSRF webhook targets pointing to cloud metadata even in dev policy', async () => {
    const { logger, lines } = makeCapturingLogger();
    const monitor = await Monitor.create({
      name: 'Metadata Hook Monitor',
      url: 'https://example.com',
      status: 'DOWN',
      webhookUrl: 'http://169.254.169.254/latest/meta-data/',
    });

    await dispatchAlert(monitor, 'DOWN', 'UP', undefined, 'Outage', {
      policy: { isProduction: false, allowPrivateTargets: true },
      logger,
    });

    expect(receivedPayloads).toHaveLength(0);
    expect(JSON.stringify(lines)).toContain('Failed to deliver webhook alert');
  });
});

describe('PingLog Retention TTL Index Helper', () => {
  it('creates a MongoDB TTL index when ttlDays is configured', async () => {
    await ensurePingLogRetentionIndex(undefined);
    await ensurePingLogRetentionIndex(30);

    const indexes = await PingLog.collection.indexes();
    const ttlIndex = indexes.find((idx) => idx.name === 'pinglog_timestamp_ttl');
    expect(ttlIndex).toBeDefined();
    expect(ttlIndex?.expireAfterSeconds).toBe(30 * 24 * 60 * 60);
  });
});
