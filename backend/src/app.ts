import cors from 'cors';
import express, { type Application, type Request, type Response } from 'express';
import helmet from 'helmet';
import { checkDatabaseHealth, type DatabaseHealthResult } from './config/database';
import { getEnvConfig, type EnvConfig } from './config/env';
import { createErrorHandler, notFoundHandler } from './middleware/errorHandler';
import { requestIdMiddleware } from './middleware/requestId';
import { createRequestLogger } from './middleware/requestLogger';
import monitorRoutes from './routes/monitorRoutes';
import { AppError } from './utils/appError';
import { asyncHandler } from './utils/asyncHandler';
import { logger, type Logger } from './utils/logger';

export interface CreateAppOptions {
  readonly envConfig?: EnvConfig;
  readonly logger?: Logger;
  readonly checkReadiness?: () => Promise<DatabaseHealthResult>;
}

const SERVICE_NAME = 'nexpulse-api';

export const createApp = (options: CreateAppOptions = {}): Application => {
  const config = options.envConfig ?? getEnvConfig();
  const appLogger = options.logger ?? logger;
  const checkReadiness = options.checkReadiness ?? checkDatabaseHealth;
  const allowedOrigins = new Set<string>(config.corsOrigins);

  const app: Application = express();

  // ── Global Security, Tracing & Access Logging ───────────────
  app.use(helmet());
  app.use(requestIdMiddleware);
  app.use(createRequestLogger(appLogger));

  // ── Explicit CORS Origin Allowlist ──────────────────────────
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.has(origin)) {
          callback(null, true);
          return;
        }
        callback(AppError.forbidden('Origin not allowed by CORS policy.', 'CORS_NOT_ALLOWED'));
      },
    }),
  );

  app.use(express.json({ limit: '10kb' }));
  app.use(express.urlencoded({ extended: true, limit: '10kb' }));

  // ── Operational Health Endpoints ────────────────────────────
  app.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({
      status: 'ok',
      service: SERVICE_NAME,
      message: 'Uptime Monitor API is running',
      environment: config.nodeEnv,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/health/live', (_req: Request, res: Response) => {
    res.status(200).json({
      status: 'ok',
      check: 'liveness',
      service: SERVICE_NAME,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  app.get(
    '/health/ready',
    asyncHandler(async (_req: Request, res: Response) => {
      const mongodb = await checkReadiness();
      const isReady = mongodb.status === 'up';

      res.status(isReady ? 200 : 503).json({
        status: isReady ? 'ok' : 'error',
        check: 'readiness',
        service: SERVICE_NAME,
        dependencies: {
          mongodb,
        },
        timestamp: new Date().toISOString(),
      });
    }),
  );

  // ── API Routes ──────────────────────────────────────────────
  app.use('/api/monitors', monitorRoutes);

  // ── 404 & Centralized Error Handlers ────────────────────────
  app.use(notFoundHandler);
  app.use(createErrorHandler(appLogger, config.isProduction));

  return app;
};

const defaultApp: Application = createApp();

export default defaultApp;

