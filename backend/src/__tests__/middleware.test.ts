import express, { type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import { createErrorHandler, notFoundHandler } from '../middleware/errorHandler';
import { REQUEST_ID_HEADER, requestIdMiddleware } from '../middleware/requestId';
import { createRequestLogger } from '../middleware/requestLogger';
import { AppError } from '../utils/appError';
import { createLogger } from '../utils/logger';

interface ErrorBody {
  status: string;
  code: string;
  message: string;
  requestId?: string;
}

describe('Request ID, Structured Access Logging & Centralized Error Middleware', () => {
  const buildTestApp = (
    isProduction: boolean,
  ): { app: express.Application; logLines: string[] } => {
    const logLines: string[] = [];
    const testLogger = createLogger({
      service: 'nexpulse-middleware-test',
      minLevel: 'debug',
      sink: (line) => {
        logLines.push(line);
      },
    });

    const app = express();
    app.use(requestIdMiddleware);
    app.use(createRequestLogger(testLogger));
    app.use(express.json());

    app.get('/ok', (req: Request, res: Response) => {
      res.status(200).json({ ok: true, requestId: req.requestId });
    });

    app.post('/echo', (req: Request, res: Response) => {
      res.status(200).json({ received: req.body as unknown });
    });

    app.get('/app-error', (_req: Request, _res: Response, next: NextFunction) => {
      next(AppError.forbidden('Origin blocked by CORS policy', 'CORS_NOT_ALLOWED'));
    });

    app.get('/validation-error', (_req: Request, _res: Response, next: NextFunction) => {
      const err = new Error('Monitor validation failed: url is invalid');
      err.name = 'ValidationError';
      next(err);
    });

    app.get('/boom', (_req: Request, _res: Response, next: NextFunction) => {
      next(new Error('Failed with mongodb://admin:secret123@localhost:27017/db'));
    });

    app.use(notFoundHandler);
    app.use(createErrorHandler(testLogger, isProduction));

    return { app, logLines };
  };

  it('generates an X-Request-Id when none is provided and logs structured request telemetry', async () => {
    const { app, logLines } = buildTestApp(false);
    const res = await request(app).get('/ok?token=should-not-appear');

    expect(res.status).toBe(200);
    const headerId = res.headers['x-request-id'];
    expect(headerId).toBeTruthy();
    expect((res.body as { requestId: string }).requestId).toBe(headerId);

    expect(logLines.length).toBeGreaterThanOrEqual(1);
    const accessLog = JSON.parse(logLines[0] ?? '{}') as Record<string, unknown>;
    expect(accessLog.requestId).toBe(headerId);
    expect(accessLog.method).toBe('GET');
    expect(accessLog.path).toBe('/ok');
    expect(accessLog.statusCode).toBe(200);
    expect(typeof accessLog.durationMs).toBe('number');
    expect(JSON.stringify(accessLog)).not.toContain('should-not-appear');
  });

  it('preserves a safe incoming X-Request-Id and replaces an unsafe one', async () => {
    const { app } = buildTestApp(false);

    const safeRes = await request(app).get('/ok').set(REQUEST_ID_HEADER, 'trace-abc_123.9');
    expect(safeRes.headers['x-request-id']).toBe('trace-abc_123.9');

    const unsafeRes = await request(app).get('/ok').set(REQUEST_ID_HEADER, 'bad id with spaces!');
    expect(unsafeRes.headers['x-request-id']).not.toBe('bad id with spaces!');
    expect(unsafeRes.headers['x-request-id']).toBeTruthy();
  });

  it('returns standardized 404 JSON with requestId for unknown routes', async () => {
    const { app } = buildTestApp(false);
    const res = await request(app).get('/does-not-exist').set(REQUEST_ID_HEADER, 'req-404');
    const body = res.body as ErrorBody;

    expect(res.status).toBe(404);
    expect(body).toEqual({
      status: 'error',
      code: 'NOT_FOUND',
      message: 'Route not found',
      requestId: 'req-404',
    });
  });

  it('maps AppError, ValidationError, and malformed JSON to proper 4xx responses', async () => {
    const { app } = buildTestApp(true);

    const corsRes = await request(app).get('/app-error');
    const corsBody = corsRes.body as ErrorBody;
    expect(corsRes.status).toBe(403);
    expect(corsBody.code).toBe('CORS_NOT_ALLOWED');

    const valRes = await request(app).get('/validation-error');
    const valBody = valRes.body as ErrorBody;
    expect(valRes.status).toBe(400);
    expect(valBody.code).toBe('VALIDATION_ERROR');

    const jsonRes = await request(app)
      .post('/echo')
      .set('Content-Type', 'application/json')
      .send('{"broken":');
    const jsonBody = jsonRes.body as ErrorBody;
    expect(jsonRes.status).toBe(400);
    expect(jsonBody.code).toBe('INVALID_JSON');
  });

  it('redacts secrets in development errors and hides raw internal messages in production', async () => {
    const dev = buildTestApp(false);
    const devRes = await request(dev.app).get('/boom');
    const devBody = devRes.body as ErrorBody;
    expect(devRes.status).toBe(500);
    expect(devBody.message).toContain('mongodb://[REDACTED]@localhost:27017/db');
    expect(devBody.message).not.toContain('secret123');

    const prod = buildTestApp(true);
    const prodRes = await request(prod.app).get('/boom');
    const prodBody = prodRes.body as ErrorBody;
    expect(prodRes.status).toBe(500);
    expect(prodBody.message).toBe('Internal Server Error');
    expect(prod.logLines.join('\n')).not.toContain('secret123');
  });
});
