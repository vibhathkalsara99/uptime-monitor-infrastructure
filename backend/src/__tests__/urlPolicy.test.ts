import { classifyIpAddress } from '../monitoring/ipClassifier';
import {
  sanitizeUrlForLogs,
  SsrfPolicyError,
  validateAndResolveTarget,
  validateUrlSyntax,
  type DnsLookupResult,
  type DnsResolver,
} from '../monitoring/urlPolicy';

const makeResolver = (map: Record<string, readonly DnsLookupResult[]>): DnsResolver => {
  return (hostname: string): Promise<readonly DnsLookupResult[]> => {
    const records = map[hostname];
    if (!records) {
      return Promise.reject(new Error(`ENOTFOUND ${hostname}`));
    }
    return Promise.resolve(records);
  };
};

describe('IP Classifier (IPv4 & IPv6 SSRF Blocklist)', () => {
  it('identifies public IPv4 and IPv6 addresses as public', () => {
    expect(classifyIpAddress('93.184.216.34')).toMatchObject({
      family: 4,
      category: 'public',
      isPublic: true,
      isMetadata: false,
    });
    expect(classifyIpAddress('1.1.1.1').isPublic).toBe(true);
    expect(classifyIpAddress('2606:2800:220:1:248:1893:25c8:1946')).toMatchObject({
      family: 6,
      category: 'public',
      isPublic: true,
      isMetadata: false,
    });
  });

  it.each([
    ['0.0.0.0', 'unspecified', false],
    ['127.0.0.1', 'loopback', false],
    ['127.255.255.254', 'loopback', false],
    ['10.0.0.1', 'private', false],
    ['100.64.0.1', 'cgnat', false],
    ['169.254.10.5', 'link_local', false],
    ['169.254.169.254', 'metadata', true],
    ['172.16.0.1', 'private', false],
    ['172.31.255.254', 'private', false],
    ['192.0.0.1', 'reserved', false],
    ['192.0.2.1', 'documentation', false],
    ['192.168.1.10', 'private', false],
    ['198.18.0.1', 'benchmark', false],
    ['198.51.100.5', 'documentation', false],
    ['203.0.113.9', 'documentation', false],
    ['224.0.0.1', 'multicast', false],
    ['240.0.0.1', 'reserved', false],
    ['255.255.255.255', 'broadcast', false],
  ])('classifies blocked IPv4 %s as %s (metadata=%s)', (ip, expectedCategory, expectedMeta) => {
    const res = classifyIpAddress(ip);
    expect(res.family).toBe(4);
    expect(res.category).toBe(expectedCategory);
    expect(res.isPublic).toBe(false);
    expect(res.isMetadata).toBe(expectedMeta);
  });

  it.each([
    ['::', 'unspecified', false],
    ['::1', 'loopback', false],
    ['::ffff:127.0.0.1', 'loopback', false],
    ['::ffff:10.0.0.5', 'private', false],
    ['::ffff:169.254.169.254', 'metadata', true],
    ['64:ff9b::169.254.169.254', 'metadata', true],
    ['64:ff9b::93.184.216.34', 'nat64', false],
    ['2002:7f00:0001::1', 'loopback', false],
    ['100::1', 'reserved', false],
    ['2001:db8::1', 'documentation', false],
    ['fc00::1', 'private', false],
    ['fd12:3456:789a::1', 'private', false],
    ['fd00:ec2::254', 'metadata', true],
    ['fe80::1', 'link_local', false],
    ['fe80::1%eth0', 'link_local', false],
    ['ff02::1', 'multicast', false],
  ])('classifies blocked IPv6 %s as %s (metadata=%s)', (ip, expectedCategory, expectedMeta) => {
    const res = classifyIpAddress(ip);
    expect(res.family).toBe(6);
    expect(res.category).toBe(expectedCategory);
    expect(res.isPublic).toBe(false);
    expect(res.isMetadata).toBe(expectedMeta);
  });
});

describe('URL Syntax & SSRF Target Resolution Policy', () => {
  it('accepts valid public HTTP/HTTPS targets and returns pinned IP metadata', async () => {
    const dnsResolver = makeResolver({
      'api.example.com': [{ address: '93.184.216.34', family: 4 }],
    });

    const target = await validateAndResolveTarget('https://api.example.com/health?key=secret123', {
      dnsResolver,
    });

    expect(target.protocol).toBe('https:');
    expect(target.hostname).toBe('api.example.com');
    expect(target.port).toBe(443);
    expect(target.resolvedAddress).toBe('93.184.216.34');
    expect(target.family).toBe(4);
    expect(target.sanitizedUrl).toBe('https://api.example.com/health');
    expect(target.sanitizedUrl).not.toContain('secret123');
  });

  it('rejects non-HTTP(S) protocols, embedded credentials, and disallowed ports', () => {
    expect(() => validateUrlSyntax('ftp://example.com/file')).toThrow(SsrfPolicyError);
    expect(() => validateUrlSyntax('file:///etc/passwd')).toThrow(SsrfPolicyError);
    expect(() => validateUrlSyntax('gopher://example.com/')).toThrow(SsrfPolicyError);

    try {
      validateUrlSyntax('https://admin:pass@example.com/health');
      fail('Expected credentials rejection');
    } catch (err) {
      expect(err).toBeInstanceOf(SsrfPolicyError);
      expect((err as SsrfPolicyError).reason).toBe('CREDENTIALS_NOT_ALLOWED');
    }

    try {
      validateUrlSyntax('http://example.com:27017/');
      fail('Expected port rejection');
    } catch (err) {
      expect(err).toBeInstanceOf(SsrfPolicyError);
      expect((err as SsrfPolicyError).reason).toBe('DISALLOWED_PORT');
    }

    expect(
      validateUrlSyntax('http://example.com:8080/', { allowedPorts: [80, 443, 8080] }).port,
    ).toBe('8080');
  });

  it('blocks obfuscated numeric/hex IPv4 loopback and direct private/metadata IP literals', async () => {
    await expect(validateAndResolveTarget('http://2130706433/')).rejects.toMatchObject({
      reason: 'BLOCKED_IP_ADDRESS',
    });
    await expect(validateAndResolveTarget('http://0x7f000001/')).rejects.toMatchObject({
      reason: 'BLOCKED_IP_ADDRESS',
    });
    await expect(validateAndResolveTarget('http://127.0.0.1/')).rejects.toMatchObject({
      reason: 'BLOCKED_IP_ADDRESS',
    });
    await expect(validateAndResolveTarget('http://[::1]/')).rejects.toMatchObject({
      reason: 'BLOCKED_IP_ADDRESS',
    });
    await expect(
      validateAndResolveTarget('http://169.254.169.254/latest/meta-data/'),
    ).rejects.toMatchObject({
      reason: 'CLOUD_METADATA_BLOCKED',
    });
    await expect(validateAndResolveTarget('http://[fd00:ec2::254]/')).rejects.toMatchObject({
      reason: 'CLOUD_METADATA_BLOCKED',
    });
  });

  it('rejects hostnames if ANY resolved DNS record points to a private or metadata IP', async () => {
    const dnsResolver = makeResolver({
      'dual.attacker.test': [
        { address: '93.184.216.34', family: 4 },
        { address: '10.0.0.42', family: 4 },
      ],
      'meta.attacker.test': [{ address: '::ffff:169.254.169.254', family: 6 }],
    });

    await expect(
      validateAndResolveTarget('https://dual.attacker.test/', { dnsResolver }),
    ).rejects.toMatchObject({
      reason: 'BLOCKED_IP_ADDRESS',
    });

    await expect(
      validateAndResolveTarget('https://meta.attacker.test/', { dnsResolver }),
    ).rejects.toMatchObject({
      reason: 'CLOUD_METADATA_BLOCKED',
    });
  });

  it('throws DNS_RESOLUTION_FAILED when hostname cannot be resolved', async () => {
    const dnsResolver = makeResolver({});
    await expect(
      validateAndResolveTarget('https://nonexistent.invalid/', { dnsResolver }),
    ).rejects.toMatchObject({
      reason: 'DNS_RESOLUTION_FAILED',
    });
  });

  it('enforces dev vs production policy: dev opt-in allows loopback but ALWAYS blocks metadata; production ignores opt-in', async () => {
    // Local development opt-in allows loopback on configured port
    const devTarget = await validateAndResolveTarget('http://127.0.0.1:5000/health', {
      isProduction: false,
      allowPrivateTargets: true,
      allowedPorts: [80, 443, 5000],
    });
    expect(devTarget.resolvedAddress).toBe('127.0.0.1');

    // Cloud metadata remains unconditionally blocked even in dev opt-in mode
    await expect(
      validateAndResolveTarget('http://169.254.169.254/latest/meta-data/', {
        isProduction: false,
        allowPrivateTargets: true,
      }),
    ).rejects.toMatchObject({
      reason: 'CLOUD_METADATA_BLOCKED',
    });

    // Production unconditionally ignores allowPrivateTargets
    await expect(
      validateAndResolveTarget('http://127.0.0.1:5000/health', {
        isProduction: true,
        allowPrivateTargets: true,
        allowedPorts: [80, 443, 5000],
      }),
    ).rejects.toMatchObject({
      reason: 'BLOCKED_IP_ADDRESS',
    });
  });

  it('sanitizes URLs for safe logging', () => {
    expect(sanitizeUrlForLogs('https://user:pass@api.example.com/v1/ping?token=abc#sec')).toBe(
      'https://api.example.com/v1/ping',
    );
    expect(sanitizeUrlForLogs('not-a-url')).toBe('<invalid-url>');
  });
});
