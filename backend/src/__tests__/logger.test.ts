import { createLogger, REDACTED_VALUE, redactStringSecrets } from '../utils/logger';

interface ParsedLogEntry {
  timestamp: string;
  level: string;
  service: string;
  message: string;
  requestId?: string;
  [key: string]: unknown;
}

describe('Structured JSON Logger', () => {
  it('emits valid JSON with timestamp, level, service, and message', () => {
    const lines: string[] = [];
    const log = createLogger({
      service: 'nexpulse-test',
      minLevel: 'debug',
      sink: (line) => {
        lines.push(line);
      },
    });

    log.info('Server started', { port: 5000 });

    expect(lines).toHaveLength(1);
    const parsed = JSON.parse(lines[0] ?? '{}') as ParsedLogEntry;
    expect(parsed.level).toBe('info');
    expect(parsed.service).toBe('nexpulse-test');
    expect(parsed.message).toBe('Server started');
    expect(parsed.port).toBe(5000);
    expect(Number.isNaN(Date.parse(parsed.timestamp))).toBe(false);
  });

  it('respects minimum log level filtering', () => {
    const lines: string[] = [];
    const log = createLogger({
      minLevel: 'warn',
      sink: (line) => {
        lines.push(line);
      },
    });

    log.debug('ignored debug');
    log.info('ignored info');
    log.warn('kept warn');
    log.error('kept error');

    expect(lines).toHaveLength(2);
    expect((JSON.parse(lines[0] ?? '{}') as ParsedLogEntry).level).toBe('warn');
    expect((JSON.parse(lines[1] ?? '{}') as ParsedLogEntry).level).toBe('error');
  });

  it('redacts sensitive keys recursively and preserves non-sensitive fields', () => {
    const lines: string[] = [];
    const log = createLogger({
      minLevel: 'debug',
      sink: (line) => {
        lines.push(line);
      },
    });

    log.info('Auth attempt', {
      username: 'vibhath',
      password: 'super-secret-password',
      headers: {
        authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.secret',
        cookie: 'session=abc123',
        'x-api-key': 'sk_live_123',
        'user-agent': 'jest-test',
      },
      nested: {
        token: 'tok_987',
        secret: 'my-secret',
        mongoUri: 'mongodb://admin:secret@localhost:27017/db',
      },
    });

    const parsed = JSON.parse(lines[0] ?? '{}') as Record<string, unknown>;
    expect(parsed.username).toBe('vibhath');
    expect(parsed.password).toBe(REDACTED_VALUE);

    const headers = parsed.headers as Record<string, unknown>;
    expect(headers.authorization).toBe(REDACTED_VALUE);
    expect(headers.cookie).toBe(REDACTED_VALUE);
    expect(headers['x-api-key']).toBe(REDACTED_VALUE);
    expect(headers['user-agent']).toBe('jest-test');

    const nested = parsed.nested as Record<string, unknown>;
    expect(nested.token).toBe(REDACTED_VALUE);
    expect(nested.secret).toBe(REDACTED_VALUE);
    expect(nested.mongoUri).toBe(REDACTED_VALUE);
  });

  it('redacts credentials embedded in connection URIs and Bearer tokens inside strings and Errors', () => {
    expect(
      redactStringSecrets('Failed connecting to mongodb://admin:mySecretPass@localhost:27017/db'),
    ).toBe('Failed connecting to mongodb://[REDACTED]@localhost:27017/db');

    expect(redactStringSecrets('Header Bearer abc.def.ghi failed')).toBe(
      'Header Bearer [REDACTED] failed',
    );

    const lines: string[] = [];
    const log = createLogger({
      minLevel: 'debug',
      sink: (line) => {
        lines.push(line);
      },
    });

    log.error('DB error', {
      error: new Error('connect ECONNREFUSED mongodb+srv://user:topsecret@cluster.example.net/db'),
    });

    const parsed = JSON.parse(lines[0] ?? '{}') as { error: { message: string } };
    expect(parsed.error.message).toContain('mongodb+srv://[REDACTED]@cluster.example.net/db');
    expect(parsed.error.message).not.toContain('topsecret');
  });

  it('propagates context via child loggers and handles circular references safely', () => {
    const lines: string[] = [];
    const rootLog = createLogger({
      minLevel: 'debug',
      sink: (line) => {
        lines.push(line);
      },
    });

    const reqLog = rootLog.child({ requestId: 'req-42' });
    const circular: Record<string, unknown> = { label: 'loop' };
    circular.self = circular;

    reqLog.info('Handled request', { payload: circular });

    const parsed = JSON.parse(lines[0] ?? '{}') as ParsedLogEntry & {
      payload: { label: string; self: string };
    };
    expect(parsed.requestId).toBe('req-42');
    expect(parsed.payload.label).toBe('loop');
    expect(parsed.payload.self).toBe('[Circular]');
  });
});

