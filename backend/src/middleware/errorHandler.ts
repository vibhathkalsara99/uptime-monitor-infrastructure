import type { ErrorRequestHandler, NextFunction, Request, RequestHandler, Response } from 'express';
import { getEnvConfig } from '../config/env';
import { AppError } from '../utils/appError';
import { logger, redactStringSecrets, type Logger } from '../utils/logger';

interface BodyParserSyntaxError extends SyntaxError {
  status?: number;
  type?: string;
}

const isJsonSyntaxError = (err: Error): err is BodyParserSyntaxError => {
  const candidate = err as BodyParserSyntaxError;
  return err instanceof SyntaxError && candidate.status === 400;
};

export const notFoundHandler: RequestHandler = (req: Request, res: Response): void => {
  res.status(404).json({
    status: 'error',
    code: 'NOT_FOUND',
    message: 'Route not found',
    ...(req.requestId ? { requestId: req.requestId } : {}),
  });
};

export const createErrorHandler = (
  log: Logger = logger,
  isProductionOverride?: boolean,
): ErrorRequestHandler => {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  return (err: Error, req: Request, res: Response, _next: NextFunction): void => {
    const isProduction = isProductionOverride ?? getEnvConfig().isProduction;
    let statusCode = 500;
    let code = 'INTERNAL_ERROR';
    let clientMessage = isProduction ? 'Internal Server Error' : redactStringSecrets(err.message);

    if (err instanceof AppError) {
      statusCode = err.statusCode;
      code = err.code;
      clientMessage = redactStringSecrets(err.message);
    } else if (err.name === 'ValidationError' || err.name === 'CastError') {
      statusCode = 400;
      code = 'VALIDATION_ERROR';
      clientMessage = redactStringSecrets(err.message);
    } else if (isJsonSyntaxError(err)) {
      statusCode = 400;
      code = 'INVALID_JSON';
      clientMessage = 'Malformed JSON request body.';
    }

    const logMeta = {
      requestId: req.requestId,
      method: req.method,
      path: req.path,
      statusCode,
      code,
      error: err,
    };

    if (statusCode >= 500) {
      log.error('Unhandled request error', logMeta);
    } else {
      log.warn('Request rejected', logMeta);
    }

    res.status(statusCode).json({
      status: 'error',
      code,
      message: clientMessage,
      ...(req.requestId ? { requestId: req.requestId } : {}),
    });
  };
};

