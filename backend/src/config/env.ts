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
}

const VALID_NODE_ENVS: readonly NodeEnv[] = ['development', 'test', 'production'];
const VALID_LOG_LEVELS: readonly LogLevel[] = ['debug', 'info', 'warn', 'error'];
const DEFAULT_DEV_CORS_ORIGINS: readonly string[] = ['http://localhost:5173'];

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
