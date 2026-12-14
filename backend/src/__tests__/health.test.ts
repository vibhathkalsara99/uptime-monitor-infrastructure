import request from 'supertest';
import app, { createApp } from '../app';
import { loadEnvConfig } from '../config/env';
import { createLogger } from '../utils/logger';

interface ReadinessBody {
  status: string;
  check: string;
  dependencies: {
    mongodb: {
      status: string;
      latencyMs?: number;
      error?: string;
    };
  };
}

describe('Health Check, CORS Allowlist & Request ID Integration', () => {
  it('should return 200 OK and status message on /health', async () => {
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.headers['x-request-id']).toBeTruthy();
    expect(res.body).toHaveProperty('status', 'ok');
    expect(res.body).toHaveProperty('service', 'nexpulse-api');
    expect(res.body).toHaveProperty('message', 'Uptime Monitor API is running');
    expect(res.body).toHaveProperty('environment', 'test');
    expect(res.body).toHaveProperty('timestamp');
  });

  it('should return 200 OK on /health/live', async () => {
    const res = await request(app).get('/health/live');

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('status', 'ok');
    expect(res.body).toHaveProperty('check', 'liveness');
    expect(res.body).toHaveProperty('uptimeSeconds');
  });

  it('should return 200 OK on /health/ready when MongoDB is connected', async () => {
    const res = await request(app).get('/health/ready');
    const body = res.body as ReadinessBody;

    expect(res.status).toBe(200);
    expect(body.status).toBe('ok');
    expect(body.check).toBe('readiness');
    expect(body.dependencies.mongodb.status).toBe('up');
    expect(typeof body.dependencies.mongodb.latencyMs).toBe('number');
  });

  it('should return 503 Service Unavailable on /health/ready when MongoDB is down', async () => {
    const silentLogger = createLogger({ minLevel: 'error', sink: () => undefined });
    const degradedApp = createApp({
      logger: silentLogger,
      checkReadiness: () =>
        Promise.resolve({
          status: 'down',
          error: 'MongoDB connection is not established',
        }),
    });

    const res = await request(degradedApp).get('/health/ready');
    const body = res.body as ReadinessBody;

    expect(res.status).toBe(503);
    expect(body.status).toBe('error');
    expect(body.check).toBe('readiness');
    expect(body.dependencies.mongodb.status).toBe('down');
  });

  it('should enforce explicit CORS allowlist', async () => {
    const silentLogger = createLogger({ minLevel: 'error', sink: () => undefined });
    const strictApp = createApp({
      envConfig: loadEnvConfig({
        NODE_ENV: 'test',
        CORS_ORIGIN: 'http://localhost:5173,https://nexpulse.example.com',
      }),
      logger: silentLogger,
    });

    const allowedRes = await request(strictApp)
      .get('/health/live')
      .set('Origin', 'https://nexpulse.example.com');
    expect(allowedRes.status).toBe(200);
    expect(allowedRes.headers['access-control-allow-origin']).toBe('https://nexpulse.example.com');

    const blockedRes = await request(strictApp)
      .get('/health/live')
      .set('Origin', 'https://untrusted.example.com');
    expect(blockedRes.status).toBe(403);
    expect(blockedRes.body).toHaveProperty('code', 'CORS_NOT_ALLOWED');
  });

  it('should return 404 for unknown routes', async () => {
    const res = await request(app).get('/unknown-route');

    expect(res.status).toBe(404);
    expect(res.body).toHaveProperty('status', 'error');
    expect(res.body).toHaveProperty('code', 'NOT_FOUND');
    expect(res.body).toHaveProperty('message', 'Route not found');
  });
});
