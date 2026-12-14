import dns from 'node:dns/promises';
import { isIP } from 'node:net';
import { classifyIpAddress } from './ipClassifier';

export type SsrfBlockReason =
  | 'INVALID_URL'
  | 'DISALLOWED_PROTOCOL'
  | 'CREDENTIALS_NOT_ALLOWED'
  | 'DISALLOWED_PORT'
  | 'DNS_RESOLUTION_FAILED'
  | 'BLOCKED_IP_ADDRESS'
  | 'CLOUD_METADATA_BLOCKED';

export class SsrfPolicyError extends Error {
  public readonly reason: SsrfBlockReason;

  constructor(reason: SsrfBlockReason, message: string) {
    super(message);
    this.name = 'SsrfPolicyError';
    this.reason = reason;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export interface DnsLookupResult {
  readonly address: string;
  readonly family: 4 | 6;
}

export type DnsResolver = (hostname: string) => Promise<readonly DnsLookupResult[]>;

export interface UrlPolicyOptions {
  readonly allowPrivateTargets?: boolean;
  readonly isProduction?: boolean;
  readonly allowedPorts?: readonly number[];
  readonly dnsResolver?: DnsResolver;
}

export interface ResolvedTarget {
  readonly normalizedUrl: string;
  readonly sanitizedUrl: string;
  readonly protocol: 'http:' | 'https:';
  readonly hostname: string;
  readonly port: number;
  readonly pathWithQuery: string;
  readonly resolvedAddress: string;
  readonly family: 4 | 6;
  readonly allResolvedAddresses: readonly DnsLookupResult[];
}

export const DEFAULT_ALLOWED_PORTS: readonly number[] = [80, 443];

// eslint-disable-next-line no-control-regex
const CONTROL_CHAR_PATTERN = /[\u0000-\u001f\u007f]/;

export const defaultDnsResolver: DnsResolver = async (
  hostname: string,
): Promise<readonly DnsLookupResult[]> => {
  const results = await dns.lookup(hostname, { all: true, verbatim: true });
  return results.map((entry) => ({
    address: entry.address,
    family: entry.family === 6 ? 6 : 4,
  }));
};

/**
 * Strips credentials, query strings, and fragments from a URL for safe logging.
 */
export const sanitizeUrlForLogs = (rawUrl: string): string => {
  try {
    const parsed = new URL(rawUrl.trim());
    return `${parsed.protocol}//${parsed.host}${parsed.pathname}`;
  } catch {
    return '<invalid-url>';
  }
};

const stripIpv6Brackets = (hostname: string): string => {
  if (hostname.startsWith('[') && hostname.endsWith(']')) {
    return hostname.slice(1, -1);
  }
  return hostname;
};

/**
 * Validates URL syntax, protocol, absence of embedded credentials, hostname, and port.
 */
export const validateUrlSyntax = (
  rawUrl: string,
  options: Pick<UrlPolicyOptions, 'allowedPorts'> = {},
): URL => {
  const trimmed = rawUrl.trim();
  if (!trimmed || CONTROL_CHAR_PATTERN.test(trimmed)) {
    throw new SsrfPolicyError('INVALID_URL', 'Please provide a valid HTTP or HTTPS URL.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new SsrfPolicyError('INVALID_URL', 'Please provide a valid HTTP or HTTPS URL.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new SsrfPolicyError(
      'DISALLOWED_PROTOCOL',
      `Protocol "${parsed.protocol}" is not allowed; only HTTP and HTTPS are supported.`,
    );
  }

  if (parsed.username !== '' || parsed.password !== '') {
    throw new SsrfPolicyError(
      'CREDENTIALS_NOT_ALLOWED',
      'URLs containing embedded username or password credentials are not allowed.',
    );
  }

  const host = stripIpv6Brackets(parsed.hostname);
  if (!host || /\s/.test(host)) {
    throw new SsrfPolicyError('INVALID_URL', 'URL must include a valid hostname.');
  }

  const allowedPorts = options.allowedPorts ?? DEFAULT_ALLOWED_PORTS;
  const effectivePort =
    parsed.port !== '' ? Number.parseInt(parsed.port, 10) : parsed.protocol === 'https:' ? 443 : 80;

  if (!Number.isInteger(effectivePort) || effectivePort < 1 || effectivePort > 65535) {
    throw new SsrfPolicyError('DISALLOWED_PORT', 'URL port must be between 1 and 65535.');
  }

  if (!allowedPorts.includes(effectivePort)) {
    throw new SsrfPolicyError(
      'DISALLOWED_PORT',
      `Port ${effectivePort} is not permitted by target URL policy.`,
    );
  }

  return parsed;
};

/**
 * Validates a target URL and resolves its DNS records against SSRF IP blocklists.
 * Returns a pinned IP address so callers can connect directly without a second DNS lookup.
 */
export const validateAndResolveTarget = async (
  rawUrl: string,
  options: UrlPolicyOptions = {},
): Promise<ResolvedTarget> => {
  const parsed = validateUrlSyntax(rawUrl, options);
  const isProduction = options.isProduction ?? true;
  const allowPrivateTargets = !isProduction && Boolean(options.allowPrivateTargets);
  const dnsResolver = options.dnsResolver ?? defaultDnsResolver;

  const hostname = stripIpv6Brackets(parsed.hostname);
  const port =
    parsed.port !== '' ? Number.parseInt(parsed.port, 10) : parsed.protocol === 'https:' ? 443 : 80;

  let resolved: readonly DnsLookupResult[];
  const literalFamily = isIP(hostname);
  if (literalFamily === 4 || literalFamily === 6) {
    resolved = [{ address: hostname, family: literalFamily }];
  } else {
    try {
      resolved = await dnsResolver(hostname);
    } catch {
      throw new SsrfPolicyError(
        'DNS_RESOLUTION_FAILED',
        `Unable to resolve hostname "${hostname}".`,
      );
    }
  }

  if (resolved.length === 0) {
    throw new SsrfPolicyError(
      'DNS_RESOLUTION_FAILED',
      `No DNS address records found for hostname "${hostname}".`,
    );
  }

  for (const record of resolved) {
    const classification = classifyIpAddress(record.address);

    if (classification.isMetadata) {
      throw new SsrfPolicyError(
        'CLOUD_METADATA_BLOCKED',
        'Target resolves to a blocked cloud metadata address.',
      );
    }

    if (!classification.isPublic) {
      const permittedDevLocal =
        allowPrivateTargets &&
        (classification.category === 'loopback' || classification.category === 'private');

      if (!permittedDevLocal) {
        throw new SsrfPolicyError(
          'BLOCKED_IP_ADDRESS',
          `Target resolves to a disallowed ${classification.category} IP address.`,
        );
      }
    }
  }

  const primary = resolved[0];
  if (!primary) {
    throw new SsrfPolicyError(
      'DNS_RESOLUTION_FAILED',
      `No DNS address records found for hostname "${hostname}".`,
    );
  }

  return {
    normalizedUrl: parsed.toString(),
    sanitizedUrl: sanitizeUrlForLogs(parsed.toString()),
    protocol: parsed.protocol as 'http:' | 'https:',
    hostname,
    port,
    pathWithQuery: `${parsed.pathname}${parsed.search}`,
    resolvedAddress: primary.address,
    family: primary.family,
    allResolvedAddresses: resolved,
  };
};

