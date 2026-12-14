import request from 'supertest';
import app from '../app';
import {
  resetMonitorTargetDnsResolver,
  setMonitorTargetDnsResolver,
} from '../controllers/monitorController';
import { Monitor } from '../models/Monitor';
import { PingLog } from '../models/PingLog';
import {
  resetScheduleLifecycleHook,
  setScheduleLifecycleHook,
  type ScheduleLifecycleHook,
} from '../monitoring/scheduleLifecycle';
import type { DnsLookupResult, DnsResolver } from '../monitoring/urlPolicy';

interface MonitorResponseBody {
  status: string;
  data: {
    _id: string;
    name: string;
    url: string;
    intervalMinutes: number;
    failureThreshold: number;
    recoveryThreshold: number;
    isActive: boolean;
    nextCheckAt: string;
    webhookUrl?: string;
    alertEmail?: string;
  };
}

interface MonitorsListResponseBody {
  status: string;
  summary: {
    totalMonitors: number;
    activeMonitors: number;
    upMonitors: number;
    downMonitors: number;
    overallUptimePercentage: number;
  };
  pagination: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
  data: Array<{
    _id: string;
    name: string;
    url: string;
  }>;
}

interface ErrorResponseBody {
  status: string;
  code: string;
  message: string;
}

const mockDnsMap: Record<string, readonly DnsLookupResult[]> = {
  'example.com': [{ address: '93.184.216.34', family: 4 }],
  'hooks.example.com': [{ address: '93.184.216.35', family: 4 }],
  'internal.attacker.test': [{ address: '10.0.0.5', family: 4 }],
  'metadata.attacker.test': [{ address: '169.254.169.254', family: 4 }],
};

const mockDnsResolver: DnsResolver = (hostname: string) => {
  const found = mockDnsMap[hostname];
  if (!found) {
    return Promise.reject(new Error(`ENOTFOUND ${hostname}`));
  }
  return Promise.resolve(found);
};

describe('Monitors API (CRUD, SSRF Policy, Pagination & Schedule Hook)', () => {
  const sampleMonitor = {
    name: 'Test Website',
    url: 'https://example.com',
    intervalMinutes: 5,
    expectedStatusCode: 200,
    failureThreshold: 3,
    recoveryThreshold: 2,
    webhookUrl: 'https://hooks.example.com/notify',
    alertEmail: 'ops@example.com',
  };

  beforeEach(() => {
    setMonitorTargetDnsResolver(mockDnsResolver);
  });

  afterEach(() => {
    resetMonitorTargetDnsResolver();
    resetScheduleLifecycleHook();
  });

  it('should create a new monitor with validated URLs, thresholds, and nextCheckAt', async () => {
    const res = await request(app).post('/api/monitors').send(sampleMonitor);
    const body = res.body as MonitorResponseBody;

    expect(res.status).toBe(201);
    expect(body.data).toHaveProperty('_id');
    expect(body.data.name).toBe(sampleMonitor.name);
    expect(body.data.url).toBe('https://example.com/');
    expect(body.data.failureThreshold).toBe(3);
    expect(body.data.recoveryThreshold).toBe(2);
    expect(body.data.nextCheckAt).toBeTruthy();
  });

  it('should reject SSRF-blocked target URLs, webhook URLs, and invalid emails with HTTP 400', async () => {
    const blockedLoopback = await request(app)
      .post('/api/monitors')
      .send({ name: 'Local', url: 'http://127.0.0.1/admin' });
    expect(blockedLoopback.status).toBe(400);
    expect((blockedLoopback.body as ErrorResponseBody).code).toBe('BLOCKED_IP_ADDRESS');

    const blockedMetadata = await request(app)
      .post('/api/monitors')
      .send({ name: 'IMDS', url: 'http://metadata.attacker.test/latest/meta-data/' });
    expect(blockedMetadata.status).toBe(400);
    expect((blockedMetadata.body as ErrorResponseBody).code).toBe('CLOUD_METADATA_BLOCKED');

    const blockedPrivateDns = await request(app)
      .post('/api/monitors')
      .send({ name: 'Internal', url: 'https://internal.attacker.test/' });
    expect(blockedPrivateDns.status).toBe(400);
    expect((blockedPrivateDns.body as ErrorResponseBody).code).toBe('BLOCKED_IP_ADDRESS');

    const blockedWebhook = await request(app).post('/api/monitors').send({
      name: 'Bad Hook',
      url: 'https://example.com',
      webhookUrl: 'http://169.254.169.254/hook',
    });
    expect(blockedWebhook.status).toBe(400);
    expect((blockedWebhook.body as ErrorResponseBody).code).toBe('CLOUD_METADATA_BLOCKED');

    const badEmail = await request(app).post('/api/monitors').send({
      name: 'Bad Email',
      url: 'https://example.com',
      alertEmail: 'not-an-email',
    });
    expect(badEmail.status).toBe(400);
    expect((badEmail.body as ErrorResponseBody).code).toBe('VALIDATION_ERROR');
  });

  it('should list monitors with accurate pagination and global summary', async () => {
    await Monitor.create([
      { ...sampleMonitor, name: 'M1' },
      { ...sampleMonitor, name: 'M2' },
      { ...sampleMonitor, name: 'M3' },
    ]);

    const res = await request(app).get('/api/monitors?page=2&limit=2');
    const body = res.body as MonitorsListResponseBody;

    expect(res.status).toBe(200);
    expect(body.summary.totalMonitors).toBe(3);
    expect(body.data).toHaveLength(1);
    expect(body.pagination).toEqual({
      page: 2,
      limit: 2,
      totalItems: 3,
      totalPages: 2,
      hasNextPage: false,
      hasPreviousPage: true,
    });
  });

  it('should retrieve, update, clear optional fields, and validate IDs', async () => {
    const monitor = await Monitor.create({
      ...sampleMonitor,
      isActive: false,
      nextCheckAt: new Date(Date.now() + 600_000),
    });

    const getRes = await request(app).get(`/api/monitors/${monitor._id.toString()}`);
    expect(getRes.status).toBe(200);
    expect((getRes.body as MonitorResponseBody).data._id).toBe(monitor._id.toString());

    const beforeResume = Date.now();
    const putRes = await request(app).put(`/api/monitors/${monitor._id.toString()}`).send({
      isActive: true,
      failureThreshold: 4,
      webhookUrl: '',
      alertEmail: '',
    });
    const updated = (putRes.body as MonitorResponseBody).data;

    expect(putRes.status).toBe(200);
    expect(updated.isActive).toBe(true);
    expect(updated.failureThreshold).toBe(4);
    expect(updated.webhookUrl).toBe('');
    expect(updated.alertEmail).toBe('');
    expect(Date.parse(updated.nextCheckAt)).toBeGreaterThanOrEqual(beforeResume - 1000);

    const invalidIdRes = await request(app).get('/api/monitors/not-an-object-id');
    expect(invalidIdRes.status).toBe(400);
    expect((invalidIdRes.body as ErrorResponseBody).code).toBe('INVALID_ID');

    const missingIdRes = await request(app).get('/api/monitors/507f1f77bcf86cd799439011');
    expect(missingIdRes.status).toBe(404);
    expect((missingIdRes.body as ErrorResponseBody).code).toBe('NOT_FOUND');
  });

  it('should delete a monitor, cascade-delete its ping logs, and invoke ScheduleLifecycleHook', async () => {
    const hook: ScheduleLifecycleHook = {
      onMonitorCreated: jest.fn().mockResolvedValue(undefined),
      onMonitorUpdated: jest.fn().mockResolvedValue(undefined),
      onMonitorDeleted: jest.fn().mockResolvedValue(undefined),
    };
    setScheduleLifecycleHook(hook);

    const createRes = await request(app).post('/api/monitors').send(sampleMonitor);
    const id = (createRes.body as MonitorResponseBody).data._id;
    expect(hook.onMonitorCreated).toHaveBeenCalledWith(
      expect.objectContaining({ monitorId: id, intervalMinutes: 5, isActive: true }),
    );

    await request(app).put(`/api/monitors/${id}`).send({ intervalMinutes: 10 });
    expect(hook.onMonitorUpdated).toHaveBeenCalledWith(
      expect.objectContaining({ monitorId: id, intervalMinutes: 10 }),
    );

    await PingLog.create({
      monitorId: id,
      statusCode: 200,
      responseTimeMs: 100,
      isUp: true,
      timestamp: new Date(),
    });

    const delRes = await request(app).delete(`/api/monitors/${id}`);
    expect(delRes.status).toBe(200);
    expect(hook.onMonitorDeleted).toHaveBeenCalledWith(id);

    expect(await Monitor.findById(id)).toBeNull();
    expect(await PingLog.countDocuments({ monitorId: id })).toBe(0);
  });
});
