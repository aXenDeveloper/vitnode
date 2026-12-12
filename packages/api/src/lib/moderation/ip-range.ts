/**
 * IP addresses and CIDR ranges as plain numbers, so a ban list can be matched
 * in memory on every runtime (no `node:net`, no database range operators).
 * Browser-safe.
 */

/** One parsed address: IPv4 in 32 bits, IPv6 in 128 bits. */
export interface ParsedIp {
  value: bigint;
  version: 4 | 6;
}

/** A normalized range: the network address with its host bits cleared. */
export interface IpRange {
  network: bigint;
  prefix: number;
  version: 4 | 6;
}

/**
 * The prefix a bare IPv6 address is widened to. One subscriber usually owns a
 * whole `/64`, so banning a single IPv6 address would be trivial to evade.
 */
export const IPV6_DEFAULT_BAN_PREFIX = 64;

const bitsOf = (version: 4 | 6) => (version === 4 ? 32 : 128);

const IPV4_PART = /^(?:0|[1-9]\d{0,2})$/;

const parseIpv4 = (text: string): bigint | null => {
  const parts = text.split(".");
  if (parts.length !== 4) return null;

  let value = 0n;
  for (const part of parts) {
    if (!IPV4_PART.test(part)) return null;
    const octet = Number(part);
    if (octet > 255) return null;
    value = (value << 8n) | BigInt(octet);
  }

  return value;
};

const HEXTET = /^[0-9a-f]{1,4}$/i;

const parseHextets = (text: string): null | number[] => {
  if (text === "") return [];
  const groups = text.split(":");
  const hextets: number[] = [];
  for (const [index, group] of groups.entries()) {
    if (index === groups.length - 1 && group.includes(".")) {
      const v4 = parseIpv4(group);
      if (v4 === null) return null;
      hextets.push(Number(v4 >> 16n), Number(v4 & 0xffffn));
      continue;
    }
    if (!HEXTET.test(group)) return null;
    hextets.push(Number.parseInt(group, 16));
  }

  return hextets;
};

const parseIpv6 = (text: string): bigint | null => {
  const zoneless = text.split("%")[0];
  const halves = zoneless.split("::");
  if (halves.length > 2) return null;

  const head = parseHextets(halves[0]);
  const tail = halves.length === 2 ? parseHextets(halves[1]) : [];
  if (!head || !tail) return null;

  const missing = 8 - head.length - tail.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) return null;

  const hextets = [...head, ...Array<number>(missing).fill(0), ...tail];

  return hextets.reduce((value, hextet) => (value << 16n) | BigInt(hextet), 0n);
};

/**
 * Parses an IPv4 or IPv6 address. An IPv4-mapped IPv6 address
 * (`::ffff:203.0.113.7`) is read as the IPv4 address it carries, so a
 * dual-stack server cannot be used to dodge an IPv4 ban.
 */
export const parseIp = (text: string): null | ParsedIp => {
  const trimmed = text.trim();
  if (!trimmed) return null;

  if (!trimmed.includes(":")) {
    const value = parseIpv4(trimmed);

    return value === null ? null : { value, version: 4 };
  }

  const value = parseIpv6(trimmed.replace(/^\[|\]$/g, ""));
  if (value === null) return null;
  if (value >> 32n === 0xffffn) {
    return { value: value & 0xffffffffn, version: 4 };
  }

  return { value, version: 6 };
};

const maskOf = (version: 4 | 6, prefix: number): bigint => {
  const bits = bitsOf(version);

  return ((1n << BigInt(prefix)) - 1n) << BigInt(bits - prefix);
};

/**
 * Parses an address or a CIDR range and clears its host bits. A bare IPv4
 * address becomes a `/32`; a bare IPv6 address becomes a
 * {@link IPV6_DEFAULT_BAN_PREFIX} range.
 */
export const parseIpRange = (text: string): IpRange | null => {
  const [address, prefixText, extra] = text.trim().split("/");
  if (extra !== undefined || address === undefined) return null;

  const ip = parseIp(address);
  if (!ip) return null;

  const bits = bitsOf(ip.version);
  let prefix: number;
  if (prefixText === undefined) {
    prefix = ip.version === 4 ? 32 : IPV6_DEFAULT_BAN_PREFIX;
  } else {
    if (!/^\d{1,3}$/.test(prefixText)) return null;
    prefix = Number(prefixText);
    // A mapped address keeps its IPv6 prefix length: `::ffff:0:0/112` is 0.0.0.0/16.
    if (ip.version === 4 && address.includes(":")) prefix -= 96;
    if (prefix < 0 || prefix > bits) return null;
  }

  return {
    network: ip.value & maskOf(ip.version, prefix),
    prefix,
    version: ip.version,
  };
};

const formatIpv4 = (value: bigint): string =>
  [24n, 16n, 8n, 0n].map(shift => String((value >> shift) & 0xffn)).join(".");

/** RFC 5952 text: lowercase, no leading zeros, the longest zero run as `::`. */
const formatIpv6 = (value: bigint): string => {
  const hextets = Array.from({ length: 8 }, (_, index) =>
    Number((value >> BigInt((7 - index) * 16)) & 0xffffn),
  );

  let bestStart = -1;
  let bestLength = 0;
  for (let start = 0; start < 8; start++) {
    let length = 0;
    while (start + length < 8 && hextets[start + length] === 0) length++;
    if (length > bestLength && length > 1) {
      bestStart = start;
      bestLength = length;
    }
  }

  const text = hextets.map(hextet => hextet.toString(16));
  if (bestStart === -1) return text.join(":");

  const head = text.slice(0, bestStart).join(":");
  const tail = text.slice(bestStart + bestLength).join(":");

  return `${head}::${tail}`;
};

/** The canonical text of a range, like `203.0.113.0/24` or `2001:db8::/64`. */
export const formatIpRange = (range: IpRange): string =>
  `${range.version === 4 ? formatIpv4(range.network) : formatIpv6(range.network)}/${range.prefix}`;

/** Whether `ip` is inside `range`. Different IP versions never match. */
export const ipInRange = (ip: ParsedIp, range: IpRange): boolean =>
  ip.version === range.version &&
  (ip.value & maskOf(range.version, range.prefix)) === range.network;
