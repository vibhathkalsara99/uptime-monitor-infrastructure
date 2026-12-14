import http from 'node:http';
import https from 'node:https';
import type { LookupFunction } from 'node:net';
import { types as utilTypes } from 'node:util';
import { redactStringSecrets } from '../utils/logger';
import type { ErrorCategory, ProbeOptions, ProbeResult } from './types';
import {
  sanitizeUrlForLogs,
  SsrfPolicyError,
  validateAndResolveTarget,
  type ResolvedTarget,
} from './urlPolicy';

const DEFAULT_MAX_REDIRECTS = 5;
const DEFAULT_MAX_RESPONSE_BYTES = 65536;
const DEFAULT_USER_AGENT = 'NexPulse-Monitor/2.0';
const REDIRECT_STATUS_CODES = new Set<number>([301, 302, 303, 307, 308]);
const SENSITIVE_REQUEST_HEADERS = new Set<string>([
  'authorization',
  'proxy-authorization',
  'cookie',
  'x-api-key',
]);

class ResponseTooLargeError extends Error {
  public readonly bytesRead: number;

  constructor(limitBytes: number, bytesRead: number) {
    super(`Response exceeded maximum allowed size of ${limitBytes} bytes`);
    this.name = 'ResponseTooLargeError';
    this.bytesRead = bytesRead;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

class ProbeTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`Request timed out after ${timeoutMs}ms`);
    this.name = 'ProbeTimeoutError';
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

class ProbeCancelledError extends Error {
  constructor() {
    super('Probe execution was cancelled');
    this.name = 'ProbeCancelledError';
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

interface HopResponse {
  readonly statusCode: number;
  readonly location?: string;
  readonly bytesRead: number;
}

const createPinnedLookup = (target: ResolvedTarget): LookupFunction => {
  return (_hostname, options, callback): void => {
    if (options.all) {
      callback(null, [{ address: target.resolvedAddress, family: target.family }]);
      return;
    }

    callback(null, target.resolvedAddress, target.family);
  };
};

const filterHeaders = (
  headers: Readonly<Record<string, string>> | undefined,
  stripSensitive: boolean,
): Record<string, string> => {
  const result: Record<string, string> = {};
  if (!headers) {
    return result;
  }

  for (const [key, value] of Object.entries(headers)) {
    if (stripSensitive && SENSITIVE_REQUEST_HEADERS.has(key.toLowerCase())) {
      continue;
    }
    result[key] = value;
  }
  return result;
};

const executeSingleHop = (
  target: ResolvedTarget,
  headers: Record<string, string>,
  maxResponseBytes: number,
  timeoutMs: number,
  timeoutSignal: AbortSignal,
  externalSignal?: AbortSignal,
): Promise<HopResponse> => {
  return new Promise<HopResponse>((resolve, reject) => {
    if (externalSignal?.aborted) {
      reject(new ProbeCancelledError());
      return;
    }
    if (timeoutSignal.aborted) {
      reject(new ProbeTimeoutError(timeoutMs));
      return;
    }

    let settled = false;
    const finishResolve = (value: HopResponse): void => {
      if (!settled) {
        settled = true;
        cleanup();
        resolve(value);
      }
    };
    const finishReject = (err: Error): void => {
      if (!settled) {
        settled = true;
        cleanup();
        reject(err);
      }
    };

    const transport = target.protocol === 'https:' ? https : http;
    const isDefaultPort =
      (target.protocol === 'https:' && target.port === 443) ||
      (target.protocol === 'http:' && target.port === 80);
    const hostHeader = isDefaultPort ? target.hostname : `${target.hostname}:${target.port}`;

    const requestOptions: https.RequestOptions = {
      protocol: target.protocol,
      hostname: target.hostname,
      port: target.port,
      path: target.pathWithQuery,
      method: 'GET',
      agent: false,
      lookup: createPinnedLookup(target),
      headers: {
        ...headers,
        Host: hostHeader,
      },
      ...(target.protocol === 'https:' ? { servername: target.hostname } : {}),
    };

    const req = transport.request(requestOptions, (res: http.IncomingMessage) => {
      const statusCode = res.statusCode ?? 0;
      const location = res.headers.location;

      // For redirects, discard body immediately and return location for SSRF re-validation
      if (REDIRECT_STATUS_CODES.has(statusCode) && typeof location === 'string' && location) {
        res.destroy();
        finishResolve({ statusCode, location, bytesRead: 0 });
        return;
      }

      // If caller does not want any body read, finish immediately on headers
      if (maxResponseBytes === 0) {
        res.destroy();
        finishResolve({ statusCode, bytesRead: 0 });
        return;
      }

      const contentLengthHeader = res.headers['content-length'];
      if (typeof contentLengthHeader === 'string') {
        const declaredBytes = Number.parseInt(contentLengthHeader, 10);
        if (Number.isFinite(declaredBytes) && declaredBytes > maxResponseBytes) {
          res.destroy();
          finishReject(new ResponseTooLargeError(maxResponseBytes, 0));
          return;
        }
      }

      let bytesRead = 0;
      res.on('data', (chunk: Buffer | string) => {
        const chunkLen = typeof chunk === 'string' ? Buffer.byteLength(chunk) : chunk.length;
        bytesRead += chunkLen;
        if (bytesRead > maxResponseBytes) {
          res.destroy();
          finishReject(new ResponseTooLargeError(maxResponseBytes, bytesRead));
        }
      });

      res.on('end', () => {
        finishResolve({ statusCode, bytesRead });
      });

      res.on('error', (err: Error) => {
        finishReject(err);
      });
    });

    const onTimeoutAbort = (): void => {
      req.destroy();
      finishReject(new ProbeTimeoutError(timeoutMs));
    };

    const onExternalAbort = (): void => {
      req.destroy();
      finishReject(new ProbeCancelledError());
    };

    const cleanup = (): void => {
      timeoutSignal.removeEventListener('abort', onTimeoutAbort);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    };

    timeoutSignal.addEventListener('abort', onTimeoutAbort, { once: true });
    externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

    req.on('error', (err: Error) => {
      if (externalSignal?.aborted) {
        finishReject(new ProbeCancelledError());
        return;
      }
      if (timeoutSignal.aborted) {
        finishReject(new ProbeTimeoutError(timeoutMs));
        return;
      }
      finishReject(err);
    });

    req.end();
  });
};

interface ErrorLike {
  readonly code?: unknown;
  readonly message?: unknown;
  readonly errors?: unknown;
}

const isErrorLike = (error: unknown): error is ErrorLike => {
  return (
    error instanceof Error ||
    utilTypes.isNativeError(error) ||
    (typeof error === 'object' && error !== null && ('code' in error || 'message' in error))
  );
};

const extractErrorDetails = (
  error: ErrorLike,
): { readonly code: string; readonly message: string } => {
  const directCode = typeof error.code === 'string' ? error.code : '';
  const directMessage = typeof error.message === 'string' ? error.message : '';

  if (directCode) {
    return {
      code: directCode,
      message: directMessage || directCode,
    };
  }

  if (Array.isArray(error.errors) && error.errors.length > 0) {
    const first = error.errors[0] as ErrorLike | undefined;
    const innerCode = typeof first?.code === 'string' ? first.code : '';
    const innerMessage = typeof first?.message === 'string' ? first.message : '';
    return {
      code: innerCode,
      message: directMessage || innerMessage || innerCode || 'Connection error',
    };
  }

  return {
    code: '',
    message: directMessage || 'Unknown probe error',
  };
};

const classifyNetworkError = (
  error: unknown,
): { readonly category: ErrorCategory; readonly message: string } => {
  if (error instanceof ProbeCancelledError) {
    return { category: 'CANCELLED', message: error.message };
  }
  if (error instanceof ProbeTimeoutError) {
    return { category: 'TIMEOUT', message: error.message };
  }
  if (error instanceof ResponseTooLargeError) {
    return { category: 'RESPONSE_TOO_LARGE', message: error.message };
  }
  if (error instanceof SsrfPolicyError) {
    if (error.reason === 'DNS_RESOLUTION_FAILED') {
      return { category: 'DNS_ERROR', message: redactStringSecrets(error.message) };
    }
    return { category: 'SSRF_BLOCKED', message: redactStringSecrets(error.message) };
  }

  if (isErrorLike(error)) {
    const { code, message } = extractErrorDetails(error);
    if (code === 'ENOTFOUND' || code === 'EAI_AGAIN' || code === 'EAI_NONAME') {
      return { category: 'DNS_ERROR', message: redactStringSecrets(message) };
    }
    if (
      code.startsWith('ERR_TLS_') ||
      code === 'DEPTH_ZERO_SELF_SIGNED_CERT' ||
      code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' ||
      code === 'CERT_HAS_EXPIRED' ||
      code === 'ERR_TLS_CERT_ALTNAME_INVALID'
    ) {
      return { category: 'TLS_ERROR', message: redactStringSecrets(message) };
    }
    if (
      code === 'ECONNREFUSED' ||
      code === 'ECONNRESET' ||
      code === 'EHOSTUNREACH' ||
      code === 'ENETUNREACH' ||
      code === 'EPIPE' ||
      code === 'ETIMEDOUT' ||
      code === 'ECONNABORTED'
    ) {
      return { category: 'CONNECTION_ERROR', message: redactStringSecrets(message) };
    }
    return { category: 'UNKNOWN', message: redactStringSecrets(message) };
  }

  return { category: 'UNKNOWN', message: 'Unknown probe error' };
};

/**
 * Stateless, SSRF-safe HTTP probe with pinned-IP DNS rebinding defense,
 * manual redirect re-validation, bounded response size, and explicit timeouts.
 */
export const executeHttpProbe = async (options: ProbeOptions): Promise<ProbeResult> => {
  const startedAt = new Date();
  const startPerf = performance.now();
  const maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
  const maxResponseBytes = options.maxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES;
  const userAgent = options.userAgent ?? DEFAULT_USER_AGENT;

  const timeoutController = new AbortController();
  const timeoutTimer = setTimeout(() => {
    timeoutController.abort();
  }, options.timeoutMs);

  let currentUrl = options.url;
  let initialOrigin: string | null = null;
  let redirectCount = 0;
  let totalBytesRead = 0;

  try {
    if (options.signal?.aborted) {
      throw new ProbeCancelledError();
    }

    for (;;) {
      const target = await validateAndResolveTarget(currentUrl, options.policy);
      const currentOrigin = `${target.protocol}//${target.hostname}:${target.port}`;
      if (initialOrigin === null) {
        initialOrigin = currentOrigin;
      }

      const isCrossOriginRedirect = redirectCount > 0 && currentOrigin !== initialOrigin;
      const requestHeaders: Record<string, string> = {
        'User-Agent': userAgent,
        Accept: '*/*',
        Connection: 'close',
        ...filterHeaders(options.headers, isCrossOriginRedirect),
      };

      const hop = await executeSingleHop(
        target,
        requestHeaders,
        maxResponseBytes,
        options.timeoutMs,
        timeoutController.signal,
        options.signal,
      );

      totalBytesRead += hop.bytesRead;

      if (REDIRECT_STATUS_CODES.has(hop.statusCode) && hop.location) {
        if (redirectCount >= maxRedirects) {
          const completedAt = new Date();
          return {
            isUp: false,
            statusCode: hop.statusCode,
            responseTimeMs: Math.round(performance.now() - startPerf),
            startedAt,
            completedAt,
            errorCategory: 'REDIRECT_LIMIT',
            errorMessage: `Exceeded maximum redirect limit (${maxRedirects})`,
            redirectCount,
            finalUrl: target.sanitizedUrl,
            bytesRead: totalBytesRead,
          };
        }

        let nextUrl: string;
        try {
          nextUrl = new URL(hop.location, target.normalizedUrl).toString();
        } catch {
          throw new SsrfPolicyError('INVALID_URL', 'Redirect location is not a valid URL.');
        }

        redirectCount += 1;
        currentUrl = nextUrl;
        continue;
      }

      const completedAt = new Date();
      const responseTimeMs = Math.round(performance.now() - startPerf);
      const expected = options.expectedStatusCode || 200;
      const isExpectedStatus =
        hop.statusCode === expected ||
        (expected === 200 && hop.statusCode >= 200 && hop.statusCode < 300);

      if (isExpectedStatus) {
        return {
          isUp: true,
          statusCode: hop.statusCode,
          responseTimeMs,
          startedAt,
          completedAt,
          errorCategory: 'NONE',
          redirectCount,
          finalUrl: target.sanitizedUrl,
          bytesRead: totalBytesRead,
        };
      }

      return {
        isUp: false,
        statusCode: hop.statusCode,
        responseTimeMs,
        startedAt,
        completedAt,
        errorCategory: 'HTTP_STATUS_MISMATCH',
        errorMessage: `HTTP status ${hop.statusCode} did not match expected ${expected}`,
        redirectCount,
        finalUrl: target.sanitizedUrl,
        bytesRead: totalBytesRead,
      };
    }
  } catch (error: unknown) {
    const completedAt = new Date();
    const responseTimeMs = Math.round(performance.now() - startPerf);
    const { category, message } = classifyNetworkError(error);
    const bytesRead = error instanceof ResponseTooLargeError ? error.bytesRead : totalBytesRead;

    return {
      isUp: false,
      responseTimeMs,
      startedAt,
      completedAt,
      errorCategory: category,
      errorMessage: message,
      redirectCount,
      finalUrl: sanitizeUrlForLogs(currentUrl),
      bytesRead,
    };
  } finally {
    clearTimeout(timeoutTimer);
  }
};
