import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { logger, type Logger } from '../utils/logger';

export const createRequestLogger = (log: Logger = logger): RequestHandler => {
  return (req: Request, res: Response, next: NextFunction): void => {
    const startTime = performance.now();

    res.on('finish', () => {
      const durationMs = Math.round(performance.now() - startTime);
      const statusCode = res.statusCode;
      const meta = {
        requestId: req.requestId,
        method: req.method,
        path: req.path,
        statusCode,
        durationMs,
        userAgent: req.get('user-agent'),
      };

      if (statusCode >= 500) {
        log.error('HTTP request completed with server error', meta);
      } else if (statusCode >= 400) {
        log.warn('HTTP request completed with client error', meta);
      } else {
        log.info('HTTP request completed', meta);
      }
    });

    next();
  };
};

