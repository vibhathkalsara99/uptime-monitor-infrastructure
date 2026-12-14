export type NodeEnv = 'development' | 'test' | 'production';
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface EnvConfig {
  readonly nodeEnv: NodeEnv;
  readonly isDevelopment: boolean;
  readonly isTest: boolean;
  readonly isProduction: boolean;
  readonly port: number;
  readonly mongoUri: string | undefined;
  readonly corsOrigins: readonly string[];
  readonly logLevel: LogLevel;
  readonly shutdownTimeoutMs: number;
  readonly alertEmail: string | undefined;
  // ── Monitoring & SSRF Policy (Phase 2) ─────────────────────
  readonly ssrfAllowPrivateTargets: boolean;
  readonly ssrfAllowedPorts: readonly number[];
  readonly probeMaxRedirects: number;
  readonly probeMaxResponseBytes: number;
  readonly probeMaxRetries: number;
  readonly probeRetryBackoffMs: number;
  readonly workerMaxConcurrency: number;
  readonly schedulerTickMs: number;
  readonly schedulerMaxJitterMs: number;
  readonly pingLogTtlDays: number | undefined;
}

const VALID_NODE_ENVS: readonly NodeEnv[] = ['development', 'test', 'production'];
const VALID_LOG_LEVELS: readonly LogLevel[] = ['debug', 'info', 'warn', 'error'];
const DEFAULT_DEV_CORS_ORIGINS: readonly string[] = ['http://localhost:5173'];
const DEFAULT_SSRF_ALLOWED_PORTS: readonly number[] = [80, 443];

const parseInteger = (
  raw: string | undefined,
  defaultValue: number,
  min: number,
  max: number,
  name: string,
  errors: string[],
): number => {
  if (raw === undefined || raw.trim() === '') {
    return defaultValue;
  }

  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    errors.push(`${name} must be an integer between ${min} and ${max}.`);
    return defaultValue;
  }

  const parsed = Number.parseInt(trimmed, 10);
  if (parsed < min || parsed > max) {
    errors.push(`${name} must be an integer between ${min} and ${max}.`);
    return defaultValue;
  }

  return parsed;
};

const parseOptionalInteger = (
  raw: string | undefined,
  min: number,
  max: number,
  name: string,
  errors: string[],
): number | undefined => {
  if (raw === undefined || raw.trim() === '') {
    return undefined;
  }

  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    errors.push(`${name} must be an integer between ${min} and ${max}.`);
    return undefined;
  }

  const parsed = Number.parseInt(trimmed, 10);
  if (parsed < min || parsed > max) {
    errors.push(`${name} must be an integer between ${min} and ${max}.`);
    return undefined;
  }

  return parsed;
};

const parseBoolean = (
  raw: string | undefined,
  defaultValue: boolean,
  name: string,
  errors: string[],
): boolean => {
  if (raw === undefined || raw.trim() === '') {
    return defaultValue;
  }

  const normalized = raw.trim().toLowerCase();
  if (normalized === 'true') {
    return true;
  }
  if (normalized === 'false') {
    return false;
  }

  errors.push(`${name} must be "true" or "false".`);
  return defaultValue;
};

const parseAllowedPorts = (raw: string | undefined, errors: string[]): readonly number[] => {
  if (raw === undefined || raw.trim() === '') {
    return DEFAULT_SSRF_ALLOWED_PORTS;
  }

  const parts = raw
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p.length > 0);

  if (parts.length === 0) {
    errors.push('SSRF_ALLOWED_PORTS must contain at least one valid port number.');
    return DEFAULT_SSRF_ALLOWED_PORTS;
  }

  const ports: number[] = [];
  for (const part of parts) {
    if (!/^\d+$/.test(part)) {
      errors.push(`SSRF_ALLOWED_PORTS entry "${part}" must be an integer between 1 and 65535.`);
      continue;
    }
    const port = Number.parseInt(part, 10);
    if (port < 1 || port > 65535) {
      errors.push(`SSRF_ALLOWED_PORTS entry "${part}" must be an integer between 1 and 65535.`);
      continue;
    }
    ports.push(port);
  }

  return ports;
};

const parseCorsOrigins = (
  raw: string | undefined,
  nodeEnv: NodeEnv,
  errors: string[],
): readonly string[] => {
  if (raw === undefined || raw.trim() === '') {
    if (nodeEnv === 'production') {
      errors.push(
        'CORS_ORIGIN is required in production and must be an explicit origin allowlist.',
      );
      return [];
    }
    return DEFAULT_DEV_CORS_ORIGINS;
  }

  const origins = raw
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);

  if (origins.length === 0) {
    errors.push('CORS_ORIGIN must contain at least one valid origin.');
    return [];
  }

  const validated: string[] = [];

  for (const origin of origins) {
    if (origin === '*') {
      errors.push('CORS_ORIGIN cannot contain wildcard "*" — configure explicit origins instead.');
      continue;
    }

    try {
      const parsed = new URL(origin);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        errors.push(`CORS_ORIGIN entry "${origin}" must use http or https protocol.`);
        continue;
      }
      if (parsed.pathname !== '/' || parsed.search !== '' || parsed.hash !== '') {
        errors.push(
          `CORS_ORIGIN entry "${origin}" must be an origin without path, query, or hash.`,
        );
        continue;
      }
      validated.push(parsed.origin);
    } catch {
      errors.push(`CORS_ORIGIN entry "${origin}" is not a valid URL origin.`);
    }
  }

  return validated;
};

const getDefaultLogLevel = (nodeEnv: NodeEnv): LogLevel => {
  if (nodeEnv === 'production') {
    return 'info';
  }
  if (nodeEnv === 'test') {
    return 'error';
  }
  return 'debug';
};

/**
 * Validates and returns a strongly-typed application configuration object.
 * Fails fast with all configuration errors collected together.
 */
export const loadEnvConfig = (rawEnv: NodeJS.ProcessEnv = process.env): EnvConfig => {
  const errors: string[] = [];

  const rawNodeEnv = rawEnv.NODE_ENV?.trim() || 'development';
  let nodeEnv: NodeEnv = 'development';
  if ((VALID_NODE_ENVS as readonly string[]).includes(rawNodeEnv)) {
    nodeEnv = rawNodeEnv as NodeEnv;
  } else {
    errors.push(`NODE_ENV must be one of: ${VALID_NODE_ENVS.join(', ')}.`);
  }

  const port = parseInteger(rawEnv.PORT, 5000, 1, 65535, 'PORT', errors);

  const rawMongoUri = rawEnv.MONGO_URI?.trim();
  let mongoUri: string | undefined;
  if (!rawMongoUri) {
    if (nodeEnv !== 'test') {
      errors.push('MONGO_URI is required to start the backend.');
    }
  } else if (!rawMongoUri.startsWith('mongodb://') && !rawMongoUri.startsWith('mongodb+srv://')) {
    errors.push('MONGO_URI must start with "mongodb://" or "mongodb+srv://".');
  } else {
    mongoUri = rawMongoUri;
  }

  const corsOrigins = parseCorsOrigins(rawEnv.CORS_ORIGIN, nodeEnv, errors);

  const rawLogLevel = rawEnv.LOG_LEVEL?.trim().toLowerCase();
  let logLevel: LogLevel = getDefaultLogLevel(nodeEnv);
  if (rawLogLevel) {
    if ((VALID_LOG_LEVELS as readonly string[]).includes(rawLogLevel)) {
      logLevel = rawLogLevel as LogLevel;
    } else {
      errors.push(`LOG_LEVEL must be one of: ${VALID_LOG_LEVELS.join(', ')}.`);
    }
  }

  const shutdownTimeoutMs = parseInteger(
    rawEnv.SHUTDOWN_TIMEOUT_MS,
    10000,
    1000,
    120000,
    'SHUTDOWN_TIMEOUT_MS',
    errors,
  );

  const rawAlertEmail = rawEnv.ALERT_EMAIL?.trim();
  const alertEmail = rawAlertEmail && rawAlertEmail.length > 0 ? rawAlertEmail : undefined;

  // ── Monitoring & SSRF Settings ─────────────────────────────
  const ssrfAllowPrivateTargets = parseBoolean(
    rawEnv.SSRF_ALLOW_PRIVATE_TARGETS,
    false,
    'SSRF_ALLOW_PRIVATE_TARGETS',
    errors,
  );

  if (nodeEnv === 'production' && ssrfAllowPrivateTargets) {
    errors.push('SSRF_ALLOW_PRIVATE_TARGETS cannot be enabled in production.');
  }

  const ssrfAllowedPorts = parseAllowedPorts(rawEnv.SSRF_ALLOWED_PORTS, errors);
  const probeMaxRedirects = parseInteger(
    rawEnv.PROBE_MAX_REDIRECTS,
    5,
    0,
    20,
    'PROBE_MAX_REDIRECTS',
    errors,
  );
  const probeMaxResponseBytes = parseInteger(
    rawEnv.PROBE_MAX_RESPONSE_BYTES,
    65536,
    0,
    1048576,
    'PROBE_MAX_RESPONSE_BYTES',
    errors,
  );
  const probeMaxRetries = parseInteger(
    rawEnv.PROBE_MAX_RETRIES,
    1,
    0,
    3,
    'PROBE_MAX_RETRIES',
    errors,
  );
  const probeRetryBackoffMs = parseInteger(
    rawEnv.PROBE_RETRY_BACKOFF_MS,
    1000,
    100,
    30000,
    'PROBE_RETRY_BACKOFF_MS',
    errors,
  );
  const workerMaxConcurrency = parseInteger(
    rawEnv.WORKER_MAX_CONCURRENCY,
    10,
    1,
    100,
    'WORKER_MAX_CONCURRENCY',
    errors,
  );
  const schedulerTickMs = parseInteger(
    rawEnv.SCHEDULER_TICK_MS,
    5000,
    1000,
    60000,
    'SCHEDULER_TICK_MS',
    errors,
  );
  const schedulerMaxJitterMs = parseInteger(
    rawEnv.SCHEDULER_MAX_JITTER_MS,
    10000,
    0,
    60000,
    'SCHEDULER_MAX_JITTER_MS',
    errors,
  );
  const pingLogTtlDays = parseOptionalInteger(
    rawEnv.PING_LOG_TTL_DAYS,
    1,
    3650,
    'PING_LOG_TTL_DAYS',
    errors,
  );

  if (errors.length > 0) {
    throw new Error(`Invalid environment configuration:\n- ${errors.join('\n- ')}`);
  }

  return Object.freeze({
    nodeEnv,
    isDevelopment: nodeEnv === 'development',
    isTest: nodeEnv === 'test',
    isProduction: nodeEnv === 'production',
    port,
    mongoUri,
    corsOrigins: Object.freeze([...corsOrigins]),
    logLevel,
    shutdownTimeoutMs,
    alertEmail,
    ssrfAllowPrivateTargets,
    ssrfAllowedPorts: Object.freeze([...ssrfAllowedPorts]),
    probeMaxRedirects,
    probeMaxResponseBytes,
    probeMaxRetries,
    probeRetryBackoffMs,
    workerMaxConcurrency,
    schedulerTickMs,
    schedulerMaxJitterMs,
    pingLogTtlDays,
  });
};

let cachedConfig: EnvConfig | null = null;

export const getEnvConfig = (): EnvConfig => {
  if (!cachedConfig) {
    cachedConfig = loadEnvConfig(process.env);
  }
  return cachedConfig;
};

export const resetEnvConfigCache = (): void => {
  cachedConfig = null;
};
