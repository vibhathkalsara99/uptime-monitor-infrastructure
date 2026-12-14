import request from 'supertest';
import app from '../app';
import { Monitor } from '../models/Monitor';
import { PingLog } from '../models/PingLog';

interface LogsResponseBody {
  status: string;
  sla: {
    totalPings: number;
    successfulPings: number;
    failedPings: number;
    slaUptimePercentage: number;
    averageResponseTimeMs: number;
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
    monitorId: string;
    statusCode?: number;
    responseTimeMs: number;
    isUp: boolean;
  }>;
}

describe('Monitor Logs API', () => {
  const sampleMonitor = {
    name: 'Test Logs Website',
    url: 'https://logs-test.com',
    intervalMinutes: 1,
    expectedStatusCode: 200,
  };

  it('should retrieve logs, calculate SLA stats, and return pagination metadata', async () => {
    const monitor = await Monitor.create(sampleMonitor);

    await PingLog.create([
      {
        monitorId: monitor._id,
        statusCode: 200,
        responseTimeMs: 150,
        isUp: true,
        timestamp: new Date(Date.now() - 1000),
      },
      {
        monitorId: monitor._id,
        statusCode: 200,
        responseTimeMs: 120,
        isUp: true,
        timestamp: new Date(Date.now() - 2000),
      },
      {
        monitorId: monitor._id,
        statusCode: 500,
        responseTimeMs: 300,
        isUp: false,
        timestamp: new Date(Date.now() - 3000),
      },
      {
        monitorId: monitor._id,
        statusCode: 200,
        responseTimeMs: 140,
        isUp: true,
        timestamp: new Date(Date.now() - 4000),
      },
    ]);

    const res = await request(app).get(`/api/monitors/${monitor._id.toString()}/logs`);
    const body = res.body as LogsResponseBody;

    expect(res.status).toBe(200);
    expect(body.status).toBe('success');
    expect(Array.isArray(body.data)).toBe(true);
    expect(body.data.length).toBe(4);
    expect(body.data[0]?.monitorId).toBe(monitor._id.toString());
    expect(body.pagination).toEqual({
      page: 1,
      limit: 50,
      totalItems: 4,
      totalPages: 1,
      hasNextPage: false,
      hasPreviousPage: false,
    });

    expect(body.sla.totalPings).toBe(4);
    expect(body.sla.successfulPings).toBe(3);
    expect(body.sla.failedPings).toBe(1);
    expect(body.sla.slaUptimePercentage).toBe(75);
    expect(body.sla.averageResponseTimeMs).toBe(178);

    // Paginated slice & invalid limit sanitization
    const page2Res = await request(app).get(
      `/api/monitors/${monitor._id.toString()}/logs?page=2&limit=2`,
    );
    const page2Body = page2Res.body as LogsResponseBody;
    expect(page2Res.status).toBe(200);
    expect(page2Body.data).toHaveLength(2);
    expect(page2Body.pagination).toEqual({
      page: 2,
      limit: 2,
      totalItems: 4,
      totalPages: 2,
      hasNextPage: false,
      hasPreviousPage: true,
    });

    const badLimitRes = await request(app).get(
      `/api/monitors/${monitor._id.toString()}/logs?limit=abc`,
    );
    expect(badLimitRes.status).toBe(200);
    expect((badLimitRes.body as LogsResponseBody).pagination.limit).toBe(50);
  });
});
