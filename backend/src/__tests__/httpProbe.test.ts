import http, { type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { executeHttpProbe } from '../monitoring/httpProbe';
import type { DnsResolver, UrlPolicyOptions } from '../monitoring/urlPolicy';

describe('Stateless Pinned-IP HTTP Probe Engine', () => {
  let server: Server;
  let port: number;
  let baseUrl: string;
  let localPolicy: UrlPolicyOptions;

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      const path = req.url ?? '/';

      if (path.startsWith('/ok')) {
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end('healthy');
        return;
      }

      if (path === '/no-content') {
        res.writeHead(204);
        res.end();
        return;
      }

      if (path === '/server-error') {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('boom');
        return;
      }

      if (path === '/slow') {
        const timer = setTimeout(() => {
          if (!res.writableEnded) {
            res.writeHead(200);
            res.end('too late');
          }
        }, 1000);
        res.on('close', () => clearTimeout(timer));
        return;
      }

      if (path === '/redirect-ok') {
        res.writeHead(302, { Location: '/ok' });
        res.end();
        return;
      }

      if (path === '/redirect-loop') {
        res.writeHead(302, { Location: '/redirect-loop' });
        res.end();
        return;
      }

      if (path === '/redirect-metadata') {
        res.writeHead(302, { Location: 'http://169.254.169.254/latest/meta-data/' });
        res.end();
        return;
      }

      if (path === '/large-stream') {
        res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
        res.end(Buffer.alloc(32768, 'a'));
        return;
      }

      if (path === '/large-declared') {
        res.writeHead(200, {
          'Content-Type': 'application/octet-stream',
          'Content-Length': '9999999',
        });
        res.end('x');
        return;
      }

      res.writeHead(404);
      res.end('not found');
    });

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        port = addr.port;
        baseUrl = `http://127.0.0.1:${port}`;
        localPolicy = {
          isProduction: false,
          allowPrivateTargets: true,
          allowedPorts: [80, 443, port],
        };
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => {
        if (err) {
          reject(err);
          return;
        }
        resolve();
      });
    });
  });

  it('succeeds on 200 OK and custom expected status code, and strips query tokens from finalUrl', async () => {
    const okRes = await executeHttpProbe({
      url: `${baseUrl}/ok?api_key=supersecret`,
      expectedStatusCode: 200,
      timeoutMs: 3000,
      policy: localPolicy,
    });

    expect(okRes.isUp).toBe(true);
    expect(okRes.statusCode).toBe(200);
    expect(okRes.errorCategory).toBe('NONE');
    expect(okRes.redirectCount).toBe(0);
    expect(okRes.responseTimeMs).toBeGreaterThanOrEqual(0);
    expect(okRes.finalUrl).toBe(`${baseUrl}/ok`);
    expect(okRes.finalUrl).not.toContain('supersecret');

    const noContentRes = await executeHttpProbe({
      url: `${baseUrl}/no-content`,
      expectedStatusCode: 204,
      timeoutMs: 3000,
      policy: localPolicy,
    });
    expect(noContentRes.isUp).toBe(true);
    expect(noContentRes.statusCode).toBe(204);
  });

  it('classifies unexpected HTTP status codes as HTTP_STATUS_MISMATCH', async () => {
    const res = await executeHttpProbe({
      url: `${baseUrl}/server-error`,
      expectedStatusCode: 200,
      timeoutMs: 3000,
      policy: localPolicy,
    });

    expect(res.isUp).toBe(false);
    expect(res.statusCode).toBe(500);
    expect(res.errorCategory).toBe('HTTP_STATUS_MISMATCH');
    expect(res.errorMessage).toContain('500');
  });

  it('enforces explicit request timeouts and external AbortSignal cancellation', async () => {
    const timeoutRes = await executeHttpProbe({
      url: `${baseUrl}/slow`,
      expectedStatusCode: 200,
      timeoutMs: 120,
      policy: localPolicy,
    });
    expect(timeoutRes.isUp).toBe(false);
    expect(timeoutRes.errorCategory).toBe('TIMEOUT');

    const externalController = new AbortController();
    setTimeout(() => externalController.abort(), 80);
    const cancelRes = await executeHttpProbe({
      url: `${baseUrl}/slow`,
      expectedStatusCode: 200,
      timeoutMs: 3000,
      signal: externalController.signal,
      policy: localPolicy,
    });
    expect(cancelRes.isUp).toBe(false);
    expect(cancelRes.errorCategory).toBe('CANCELLED');
  });

  it('classifies DNS resolution failures and connection errors safely', async () => {
    const failingDns: DnsResolver = () => Promise.reject(new Error('ENOTFOUND nope.invalid'));
    const dnsRes = await executeHttpProbe({
      url: 'https://nope.invalid/health',
      expectedStatusCode: 200,
      timeoutMs: 2000,
      policy: { dnsResolver: failingDns },
    });
    expect(dnsRes.isUp).toBe(false);
    expect(dnsRes.errorCategory).toBe('DNS_ERROR');

    // Bind and close an ephemeral port to reliably trigger ECONNREFUSED locally
    const closedPort = await new Promise<number>((resolve) => {
      const tmp = http.createServer();
      tmp.listen(0, '127.0.0.1', () => {
        const unused = (tmp.address() as AddressInfo).port;
        tmp.close(() => resolve(unused));
      });
    });

    const connRes = await executeHttpProbe({
      url: `http://127.0.0.1:${closedPort}/`,
      expectedStatusCode: 200,
      timeoutMs: 2000,
      policy: {
        isProduction: false,
        allowPrivateTargets: true,
        allowedPorts: [closedPort],
      },
    });
    expect(connRes.isUp).toBe(false);
    expect(connRes.errorCategory).toBe('CONNECTION_ERROR');
  });

  it('blocks loopback/private targets under default SSRF policy and blocks redirects to cloud metadata', async () => {
    // Default policy (production-safe) rejects loopback immediately
    const blockedDirect = await executeHttpProbe({
      url: `${baseUrl}/ok`,
      expectedStatusCode: 200,
      timeoutMs: 2000,
      policy: { allowedPorts: [80, 443, port] },
    });
    expect(blockedDirect.isUp).toBe(false);
    expect(blockedDirect.errorCategory).toBe('SSRF_BLOCKED');

    // Redirect to 169.254.169.254 is blocked even when localPolicy allows loopback
    const blockedRedirect = await executeHttpProbe({
      url: `${baseUrl}/redirect-metadata`,
      expectedStatusCode: 200,
      timeoutMs: 2000,
      policy: localPolicy,
    });
    expect(blockedRedirect.isUp).toBe(false);
    expect(blockedRedirect.errorCategory).toBe('SSRF_BLOCKED');
    expect(blockedRedirect.redirectCount).toBe(1);
  });

  it('follows valid redirects and enforces maxRedirects limit', async () => {
    const okRedirect = await executeHttpProbe({
      url: `${baseUrl}/redirect-ok`,
      expectedStatusCode: 200,
      timeoutMs: 3000,
      policy: localPolicy,
    });
    expect(okRedirect.isUp).toBe(true);
    expect(okRedirect.statusCode).toBe(200);
    expect(okRedirect.redirectCount).toBe(1);

    const loopRes = await executeHttpProbe({
      url: `${baseUrl}/redirect-loop`,
      expectedStatusCode: 200,
      timeoutMs: 3000,
      maxRedirects: 2,
      policy: localPolicy,
    });
    expect(loopRes.isUp).toBe(false);
    expect(loopRes.errorCategory).toBe('REDIRECT_LIMIT');
    expect(loopRes.redirectCount).toBe(2);
  });

  it('defends against DNS rebinding by pinning the validated IP and never resolving a second time', async () => {
    let lookupCalls = 0;
    const rebindingDns: DnsResolver = () => {
      lookupCalls += 1;
      if (lookupCalls === 1) {
        return Promise.resolve([{ address: '127.0.0.1', family: 4 }]);
      }
      // Second lookup simulates an attacker rebinding DNS to AWS IMDS
      return Promise.resolve([{ address: '169.254.169.254', family: 4 }]);
    };

    const res = await executeHttpProbe({
      url: `http://rebind.test:${port}/ok`,
      expectedStatusCode: 200,
      timeoutMs: 3000,
      policy: {
        isProduction: false,
        allowPrivateTargets: true,
        allowedPorts: [port],
        dnsResolver: rebindingDns,
      },
    });

    expect(res.isUp).toBe(true);
    expect(res.statusCode).toBe(200);
    // Crucial proof: DNS was queried ONCE and the socket connected directly to the pinned IP
    expect(lookupCalls).toBe(1);
  });

  it('enforces bounded response size limits on both streamed bodies and Content-Length headers', async () => {
    const streamRes = await executeHttpProbe({
      url: `${baseUrl}/large-stream`,
      expectedStatusCode: 200,
      timeoutMs: 3000,
      maxResponseBytes: 1024,
      policy: localPolicy,
    });
    expect(streamRes.isUp).toBe(false);
    expect(streamRes.errorCategory).toBe('RESPONSE_TOO_LARGE');

    const declaredRes = await executeHttpProbe({
      url: `${baseUrl}/large-declared`,
      expectedStatusCode: 200,
      timeoutMs: 3000,
      maxResponseBytes: 1024,
      policy: localPolicy,
    });
    expect(declaredRes.isUp).toBe(false);
    expect(declaredRes.errorCategory).toBe('RESPONSE_TOO_LARGE');
    expect(declaredRes.bytesRead).toBe(0);
  });
});
