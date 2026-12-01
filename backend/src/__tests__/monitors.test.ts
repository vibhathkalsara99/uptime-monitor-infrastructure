import request from 'supertest';
import app from '../server';
import { Monitor } from '../models/Monitor';

interface MonitorResponseBody {
  status: string;
  data: {
    _id: string;
    name: string;
    url: string;
  };
}

interface MonitorsListResponseBody {
  status: string;
  summary: {
    totalMonitors: number;
  };
  data: Array<{
    _id: string;
    name: string;
    url: string;
  }>;
}

describe('Monitors API', () => {
  const sampleMonitor = {
    name: 'Test Website',
    url: 'https://example.com',
    intervalMinutes: 5,
    expectedStatusCode: 200,
  };

  it('should create a new monitor', async () => {
    const res = await request(app).post('/api/monitors').send(sampleMonitor);
    const body = res.body as MonitorResponseBody;

    expect(res.status).toBe(201);
    expect(body.data).toHaveProperty('_id');
    expect(body.data.name).toBe(sampleMonitor.name);
    expect(body.data.url).toBe(sampleMonitor.url);
  });

  it('should list monitors', async () => {
    await Monitor.create(sampleMonitor);

    const res = await request(app).get('/api/monitors');
    const body = res.body as MonitorsListResponseBody;

    expect(res.status).toBe(200);
    expect(Array.isArray(body.data)).toBeTruthy();
    expect(body.data.length).toBeGreaterThanOrEqual(1);
    expect(body.summary).toHaveProperty('totalMonitors');
  });

  it('should retrieve a single monitor by ID', async () => {
    const monitor = await Monitor.create(sampleMonitor);

    const res = await request(app).get(`/api/monitors/${monitor._id.toString()}`);
    const body = res.body as MonitorResponseBody;

    expect(res.status).toBe(200);
    expect(body.data._id).toBe(monitor._id.toString());
  });

  it('should delete a monitor', async () => {
    const monitor = await Monitor.create(sampleMonitor);

    const res = await request(app).delete(`/api/monitors/${monitor._id.toString()}`);
    expect(res.status).toBe(200);

    const check = await Monitor.findById(monitor._id);
    expect(check).toBeNull();
  });
});
