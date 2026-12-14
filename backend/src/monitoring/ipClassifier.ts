import { isIP } from 'node:net';

export type IpCategory =
  | 'public'
  | 'loopback'
  | 'private'
  | 'link_local'
  | 'metadata'
  | 'cgnat'
  | 'multicast'
  | 'unspecified'
  | 'documentation'
  | 'benchmark'
  | 'reserved'
  | 'broadcast'
  | 'nat64'
  | 'invalid';

export interface IpClassification {
  readonly ip: string;
  readonly family: 4 | 6 | 0;
  readonly category: IpCategory;
  readonly isPublic: boolean;
  readonly isMetadata: boolean;
}

const parseIpv4ToUint32 = (ip: string): number | null => {
  const octets = ip.split('.');
  if (octets.length !== 4) {
    return null;
  }

  let value = 0;
  for (const part of octets) {
    if (!/^\d{1,3}$/.test(part)) {
      return null;
    }
    const num = Number.parseInt(part, 10);
    if (num < 0 || num > 255) {
      return null;
    }
    value = ((value << 8) | num) >>> 0;
  }

  return value;
};

const uint32ToIpv4 = (value: number): string => {
  return [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff].join(
    '.',
  );
};

const ipv4InCidr = (ipInt: number, baseIp: string, prefixLen: number): boolean => {
  const baseInt = parseIpv4ToUint32(baseIp);
  if (baseInt === null) {
    return false;
  }
  if (prefixLen === 0) {
    return true;
  }
  const mask = prefixLen === 32 ? 0xffffffff : ~((1 << (32 - prefixLen)) - 1) >>> 0;
  return (ipInt & mask) >>> 0 === (baseInt & mask) >>> 0;
};

const classifyIpv4 = (ip: string): IpClassification => {
  const ipInt = parseIpv4ToUint32(ip);
  if (ipInt === null) {
    return { ip, family: 0, category: 'invalid', isPublic: false, isMetadata: false };
  }

  const makeResult = (category: IpCategory): IpClassification => ({
    ip,
    family: 4,
    category,
    isPublic: category === 'public',
    isMetadata: category === 'metadata',
  });

  // Cloud instance metadata endpoint (AWS/GCP/Azure IMDS) — unconditionally blocked
  if (ipv4InCidr(ipInt, '169.254.169.254', 32)) {
    return makeResult('metadata');
  }
  if (ipv4InCidr(ipInt, '0.0.0.0', 8)) {
    return makeResult('unspecified');
  }
  if (ipv4InCidr(ipInt, '127.0.0.0', 8)) {
    return makeResult('loopback');
  }
  if (ipv4InCidr(ipInt, '10.0.0.0', 8)) {
    return makeResult('private');
  }
  if (ipv4InCidr(ipInt, '100.64.0.0', 10)) {
    return makeResult('cgnat');
  }
  if (ipv4InCidr(ipInt, '169.254.0.0', 16)) {
    return makeResult('link_local');
  }
  if (ipv4InCidr(ipInt, '172.16.0.0', 12)) {
    return makeResult('private');
  }
  if (ipv4InCidr(ipInt, '192.0.0.0', 24)) {
    return makeResult('reserved');
  }
  if (
    ipv4InCidr(ipInt, '192.0.2.0', 24) ||
    ipv4InCidr(ipInt, '198.51.100.0', 24) ||
    ipv4InCidr(ipInt, '203.0.113.0', 24)
  ) {
    return makeResult('documentation');
  }
  if (ipv4InCidr(ipInt, '192.168.0.0', 16)) {
    return makeResult('private');
  }
  if (ipv4InCidr(ipInt, '198.18.0.0', 15)) {
    return makeResult('benchmark');
  }
  if (ipv4InCidr(ipInt, '224.0.0.0', 4)) {
    return makeResult('multicast');
  }
  if (ipv4InCidr(ipInt, '255.255.255.255', 32)) {
    return makeResult('broadcast');
  }
  if (ipv4InCidr(ipInt, '240.0.0.0', 4)) {
    return makeResult('reserved');
  }

  return makeResult('public');
};

const parseIpv6ToBigInt = (rawIp: string): bigint | null => {
  // Strip optional zone index (e.g. fe80::1%eth0)
  const ip = rawIp.split('%')[0] ?? '';
  if (isIP(ip) !== 6) {
    return null;
  }

  const halves = ip.split('::');
  if (halves.length > 2) {
    return null;
  }

  const expandGroupList = (segment: string): number[] | null => {
    if (segment === '') {
      return [];
    }
    const parts = segment.split(':');
    const groups: number[] = [];
    for (const part of parts) {
      if (part.includes('.')) {
        const ipv4Int = parseIpv4ToUint32(part);
        if (ipv4Int === null) {
          return null;
        }
        groups.push((ipv4Int >>> 16) & 0xffff, ipv4Int & 0xffff);
      } else {
        if (!/^[0-9a-fA-F]{1,4}$/.test(part)) {
          return null;
        }
        groups.push(Number.parseInt(part, 16));
      }
    }
    return groups;
  };

  const left = expandGroupList(halves[0] ?? '');
  const right = halves.length === 2 ? expandGroupList(halves[1] ?? '') : [];
  if (left === null || right === null) {
    return null;
  }

  let fullGroups: number[];
  if (halves.length === 2) {
    const missing = 8 - (left.length + right.length);
    if (missing < 1) {
      return null;
    }
    fullGroups = [...left, ...new Array<number>(missing).fill(0), ...right];
  } else {
    if (left.length !== 8) {
      return null;
    }
    fullGroups = left;
  }

  let result = 0n;
  for (const group of fullGroups) {
    result = (result << 16n) | BigInt(group);
  }
  return result;
};

const ipv6InPrefix = (ipBigInt: bigint, baseIpv6: string, prefixLen: number): boolean => {
  const baseBigInt = parseIpv6ToBigInt(baseIpv6);
  if (baseBigInt === null) {
    return false;
  }
  const shift = BigInt(128 - prefixLen);
  return ipBigInt >> shift === baseBigInt >> shift;
};

const classifyIpv6 = (ip: string): IpClassification => {
  const ipBigInt = parseIpv6ToBigInt(ip);
  if (ipBigInt === null) {
    return { ip, family: 0, category: 'invalid', isPublic: false, isMetadata: false };
  }

  const makeResult = (category: IpCategory): IpClassification => ({
    ip,
    family: 6,
    category,
    isPublic: category === 'public',
    isMetadata: category === 'metadata',
  });

  // AWS EC2 IPv6 Instance Metadata Service (fd00:ec2::254)
  if (ipv6InPrefix(ipBigInt, 'fd00:ec2::254', 128)) {
    return makeResult('metadata');
  }

  // IPv4-mapped IPv6 (::ffff:0:0/96) — unwrap embedded IPv4 and classify it
  if (ipv6InPrefix(ipBigInt, '::ffff:0:0', 96)) {
    const embeddedIpv4 = uint32ToIpv4(Number(ipBigInt & 0xffffffffn));
    const inner = classifyIpv4(embeddedIpv4);
    return {
      ip,
      family: 6,
      category: inner.category,
      isPublic: inner.isPublic,
      isMetadata: inner.isMetadata,
    };
  }

  // NAT64 well-known prefix (64:ff9b::/96) & local-use (64:ff9b:1::/48)
  if (ipv6InPrefix(ipBigInt, '64:ff9b::', 96)) {
    const embeddedIpv4 = uint32ToIpv4(Number(ipBigInt & 0xffffffffn));
    const inner = classifyIpv4(embeddedIpv4);
    return {
      ip,
      family: 6,
      category: inner.isMetadata ? 'metadata' : 'nat64',
      isPublic: false,
      isMetadata: inner.isMetadata,
    };
  }
  if (ipv6InPrefix(ipBigInt, '64:ff9b:1::', 48)) {
    return makeResult('nat64');
  }

  // 6to4 transition addresses (2002::/16) — inspect embedded IPv4 (bits 16..47)
  if (ipv6InPrefix(ipBigInt, '2002::', 16)) {
    const embeddedIpv4 = uint32ToIpv4(Number((ipBigInt >> 80n) & 0xffffffffn));
    const inner = classifyIpv4(embeddedIpv4);
    if (!inner.isPublic) {
      return {
        ip,
        family: 6,
        category: inner.category,
        isPublic: false,
        isMetadata: inner.isMetadata,
      };
    }
  }

  if (ipBigInt === 0n) {
    return makeResult('unspecified');
  }
  if (ipBigInt === 1n) {
    return makeResult('loopback');
  }
  if (ipv6InPrefix(ipBigInt, '100::', 64)) {
    return makeResult('reserved');
  }
  if (ipv6InPrefix(ipBigInt, '2001:db8::', 32)) {
    return makeResult('documentation');
  }
  if (ipv6InPrefix(ipBigInt, 'fc00::', 7)) {
    return makeResult('private');
  }
  if (ipv6InPrefix(ipBigInt, 'fe80::', 10)) {
    return makeResult('link_local');
  }
  if (ipv6InPrefix(ipBigInt, 'ff00::', 8)) {
    return makeResult('multicast');
  }

  return makeResult('public');
};

/**
 * Classifies an IPv4 or IPv6 address against non-public / SSRF-sensitive ranges.
 */
export const classifyIpAddress = (rawIp: string): IpClassification => {
  const ip = rawIp.trim();
  const baseIp = ip.split('%')[0] ?? '';
  const family = isIP(baseIp);

  if (family === 4) {
    return classifyIpv4(baseIp);
  }
  if (family === 6) {
    return classifyIpv6(ip);
  }

  return {
    ip,
    family: 0,
    category: 'invalid',
    isPublic: false,
    isMetadata: false,
  };
};
