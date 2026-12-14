import { getEnvConfig, type LogLevel } from '../config/env';

const LOG_LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const SENSITIVE_KEY_PATTERN =
  /^(password|pass|passwd|pwd|token|accesstoken|access_token|refreshtoken|refresh_token|secret|authorization|cookie|set-cookie|apikey|api_key|x-api-key|mongouri|mongo_uri|connectionstring|connection_string|credential|credentials|privatekey|private_key)$/i;

const URI_CREDENTIALS_PATTERN = /([a-z][a-z0-9+.-]*:\/\/)([^/\s:@]+):([^/\s@]+)@/gi;
const AUTH_SCHEME_PATTERN = /\b(Bearer|Basic)\s+[A-Za-z0-9\-._~+/]+=*/gi;

export const REDACTED_VALUE = '[REDACTED]';

export const redactStringSecrets = (input: string): string => {
  return input
    .replace(URI_CREDENTIALS_PATTERN, `$1${REDACTED_VALUE}@`)
    .replace(AUTH_SCHEME_PATTERN, `$1 ${REDACTED_VALUE}`);
};

const sanitizeValue = (value: unknown, seen: WeakSet<object>): unknown => {
  if (typeof value === 'string') {
    return redactStringSecrets(value);
  }

  if (
    value === null ||
    value === undefined ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return value;
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactStringSecrets(value.message),
    };
  }

  if (typeof value !== 'object') {
    return String(value);
  }

  if (seen.has(value)) {
    return '[Circular]';
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, seen));
  }

  const sanitized: Record<string, unknown> = {};
  for (const [key, entryValue] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      sanitized[key] = REDACTED_VALUE;
    } else {
      sanitized[key] = sanitizeValue(entryValue, seen);
    }
  }

  return sanitized;
};

export const redactSensitiveData = (meta: Record<string, unknown>): Record<string, unknown> => {
  return sanitizeValue(meta, new WeakSet<object>()) as Record<string, unknown>;
};

export type LogMeta = Record<string, unknown>;

export interface Logger {
  debug(message: string, meta?: LogMeta): void;
  info(message: string, meta?: LogMeta): void;
  warn(message: string, meta?: LogMeta): void;
  error(message: string, meta?: LogMeta): void;
  child(bindings: LogMeta): Logger;
}

export interface CreateLoggerOptions {
  readonly service?: string;
  readonly minLevel?: LogLevel;
  readonly context?: LogMeta;
  readonly sink?: (serializedLine: string, level: LogLevel) => void;
}

const defaultSink = (serializedLine: string, level: LogLevel): void => {
  if (level === 'error') {
    process.stderr.write(`${serializedLine}\n`);
    return;
  }
  process.stdout.write(`${serializedLine}\n`);
};

const resolveMinLevel = (explicitLevel?: LogLevel): LogLevel => {
  if (explicitLevel) {
    return explicitLevel;
  }
  try {
    return getEnvConfig().logLevel;
  } catch {
    return 'info';
  }
};

export const createLogger = (options: CreateLoggerOptions = {}): Logger => {
  const service = options.service ?? 'nexpulse-api';
  const baseContext = options.context ? redactSensitiveData(options.context) : {};
  const sink = options.sink ?? defaultSink;

  const write = (level: LogLevel, message: string, meta?: LogMeta): void => {
    const threshold = resolveMinLevel(options.minLevel);
    if (LOG_LEVEL_WEIGHT[level] < LOG_LEVEL_WEIGHT[threshold]) {
      return;
    }

    const sanitizedMeta = meta ? redactSensitiveData(meta) : {};
    const entry: Record<string, unknown> = {
      timestamp: new Date().toISOString(),
      level,
      service,
      ...baseContext,
      ...sanitizedMeta,
      message: redactStringSecrets(message),
    };

    sink(JSON.stringify(entry), level);
  };

  return {
    debug: (message: string, meta?: LogMeta): void => write('debug', message, meta),
    info: (message: string, meta?: LogMeta): void => write('info', message, meta),
    warn: (message: string, meta?: LogMeta): void => write('warn', message, meta),
    error: (message: string, meta?: LogMeta): void => write('error', message, meta),
    child: (bindings: LogMeta): Logger =>
      createLogger({
        service,
        ...(options.minLevel !== undefined ? { minLevel: options.minLevel } : {}),
        context: { ...baseContext, ...bindings },
        sink,
      }),
  };
};

export const logger: Logger = createLogger({ service: 'nexpulse-api' });

