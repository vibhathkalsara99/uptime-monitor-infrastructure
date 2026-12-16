import { getEnvConfig, loadEnvConfig, resetEnvConfigCache } from '../config/env';
import { checkDatabaseHealth } from '../config/database';

describe('Environment Configuration Validation', () => {
  afterEach(() => {
    resetEnvConfigCache();
  });

  it('loads valid development configuration with sensible defaults', () => {
    const config = loadEnvConfig({
      NODE_ENV: 'development',
      MONGO_URI: 'mongodb://admin:secret@localhost:27017/uptime_monitor?authSource=admin',
    });

    expect(config.nodeEnv).toBe('development');
    expect(config.isDevelopment).toBe(true);
    expect(config.isProduction).toBe(false);
    expect(config.port).toBe(5000);
    expect(config.corsOrigins).toEqual(['http://localhost:5173']);
    expect(config.logLevel).toBe('debug');
    expect(config.shutdownTimeoutMs).toBe(10000);
    expect(config.probeMaxResponseBytes).toBe(0);
    expect(config.alertEmail).toBeUndefined();
  });

  it('allows omitted MONGO_URI in test environment', () => {
    const config = loadEnvConfig({
      NODE_ENV: 'test',
    });

    expect(config.isTest).toBe(true);
    expect(config.mongoUri).toBeUndefined();
    expect(config.logLevel).toBe('error');
  });

  it('loads valid production configuration with multiple CORS origins', () => {
    const config = loadEnvConfig({
      NODE_ENV: 'production',
      PORT: '8080',
      MONGO_URI: 'mongodb+srv://user:pass@cluster.example.net/nexpulse',
      CORS_ORIGIN: 'https://nexpulse.example.com, https://admin.nexpulse.example.com',
      LOG_LEVEL: 'warn',
      SHUTDOWN_TIMEOUT_MS: '15000',
      ALERT_EMAIL: 'ops@nexpulse.example.com',
    });

    expect(config.isProduction).toBe(true);
    expect(config.port).toBe(8080);
    expect(config.corsOrigins).toEqual([
      'https://nexpulse.example.com',
      'https://admin.nexpulse.example.com',
    ]);
    expect(config.logLevel).toBe('warn');
    expect(config.shutdownTimeoutMs).toBe(15000);
    expect(config.alertEmail).toBe('ops@nexpulse.example.com');
  });

  it('fails fast when MONGO_URI is missing in development or production', () => {
    expect(() =>
      loadEnvConfig({
        NODE_ENV: 'development',
      }),
    ).toThrow(/MONGO_URI is required/);

    expect(() =>
      loadEnvConfig({
        NODE_ENV: 'production',
        CORS_ORIGIN: 'https://nexpulse.example.com',
      }),
    ).toThrow(/MONGO_URI is required/);
  });

  it('rejects missing or wildcard CORS_ORIGIN in production', () => {
    expect(() =>
      loadEnvConfig({
        NODE_ENV: 'production',
        MONGO_URI: 'mongodb://localhost:27017/nexpulse',
      }),
    ).toThrow(/CORS_ORIGIN is required in production/);

    expect(() =>
      loadEnvConfig({
        NODE_ENV: 'production',
        MONGO_URI: 'mongodb://localhost:27017/nexpulse',
        CORS_ORIGIN: '*',
      }),
    ).toThrow(/cannot contain wildcard/);
  });

  it('collects multiple invalid variables into a single startup error', () => {
    expect(() =>
      loadEnvConfig({
        NODE_ENV: 'staging',
        PORT: '99999',
        MONGO_URI: 'http://not-mongo:27017',
        CORS_ORIGIN: 'https://example.com/with-path',
        LOG_LEVEL: 'verbose',
        SHUTDOWN_TIMEOUT_MS: '50',
      }),
    ).toThrow(
      /NODE_ENV[\s\S]*PORT[\s\S]*MONGO_URI[\s\S]*CORS_ORIGIN[\s\S]*LOG_LEVEL[\s\S]*SHUTDOWN_TIMEOUT_MS/,
    );
  });

  it('rejects enabling SSRF_ALLOW_PRIVATE_TARGETS in production and parses monitoring settings', () => {
    expect(() =>
      loadEnvConfig({
        NODE_ENV: 'production',
        MONGO_URI: 'mongodb://localhost:27017/nexpulse',
        CORS_ORIGIN: 'https://nexpulse.example.com',
        SSRF_ALLOW_PRIVATE_TARGETS: 'true',
      }),
    ).toThrow(/SSRF_ALLOW_PRIVATE_TARGETS cannot be enabled in production/);

    const devConfig = loadEnvConfig({
      NODE_ENV: 'development',
      MONGO_URI: 'mongodb://localhost:27017/nexpulse',
      SSRF_ALLOW_PRIVATE_TARGETS: 'true',
      SSRF_ALLOWED_PORTS: '80,443,5000',
      PROBE_MAX_REDIRECTS: '3',
      WORKER_MAX_CONCURRENCY: '20',
      PING_LOG_TTL_DAYS: '30',
    });

    expect(devConfig.ssrfAllowPrivateTargets).toBe(true);
    expect(devConfig.ssrfAllowedPorts).toEqual([80, 443, 5000]);
    expect(devConfig.probeMaxRedirects).toBe(3);
    expect(devConfig.workerMaxConcurrency).toBe(20);
    expect(devConfig.pingLogTtlDays).toBe(30);
  });

  it('caches configuration via getEnvConfig and resets cleanly', () => {
    const first = getEnvConfig();
    const second = getEnvConfig();
    expect(first).toBe(second);

    resetEnvConfigCache();
    const third = getEnvConfig();
    expect(third).not.toBe(first);
    expect(third.isTest).toBe(true);
  });
});

describe('Database Health Check', () => {
  it('reports up status with latency when MongoDB is connected', async () => {
    const result = await checkDatabaseHealth();
    expect(result.status).toBe('up');
    expect(typeof result.latencyMs).toBe('number');
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
  });
});
