import { z } from "zod";

const ipv4 = z.ipv4();
const ipv6 = z.ipv6();

// Match entire endpoints, including bracketed IPv6 with a port. A period
// ending a sentence and other surrounding punctuation stay outside the match.
const candidate =
  /(?<![\w.])(?:\[[\da-f:.]+\](?::\d+)?|(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?|[\da-f]*:[\da-f:]*:[\da-f:]+)(?![\w:]|\.\w)/giu;

const validAddress = (value: string) => {
  const match = /^(?:\[([^\]]+)\]|([\d.]+))(?::(\d+))?$/u.exec(value);
  if (!match) return ipv6.safeParse(value).success;
  const [, v6, v4, port] = match;
  if (port && (Number(port) < 1 || Number(port) > 65535)) return false;
  return v6 ? ipv6.safeParse(v6).success : ipv4.safeParse(v4).success;
};

/**
 * Keep addresses copyable even when the sidebar clamps a long description.
 * Move standalone addresses out of the excerpt, leaving prose intact when
 * an address is part of a sentence.
 */
export const forumDescription = (description: null | string) => {
  const text = description?.trim() ?? "";
  const addresses = new Set<string>();
  for (const [value] of text.matchAll(candidate)) {
    if (validAddress(value)) addresses.add(value);
  }
  const excerpt = addresses.size
    ? text
        .split("\n")
        .filter(line => !addresses.has(line.trim().replace(/^ip\s*:\s*/iu, "")))
        .join("\n")
        .trim()
    : text;

  return { addresses: [...addresses], excerpt };
};
