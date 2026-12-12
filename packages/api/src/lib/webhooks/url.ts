import { lookup as dnsLookup } from "node:dns";
import { isIP } from "node:net";

import type { ResolveHost } from "../remote-image";
import type { WebhookUrlError } from "./const";

import { isPublicIpAddress } from "../remote-image";
import { WEBHOOK_LIMITS } from "./const";

const resolveHostAddresses: ResolveHost = async hostname =>
  await new Promise((resolve, reject) => {
    dnsLookup(hostname, { all: true }, (error, addresses) => {
      if (error) {
        reject(error);

        return;
      }

      resolve(addresses.map(entry => entry.address));
    });
  });

// Workers cannot resolve a name to an address, and their `fetch` cannot reach
// private ranges anyway; the literal checks still run there.
const canResolveHosts = (): boolean =>
  globalThis.navigator?.userAgent !== "Cloudflare-Workers";

export interface CheckWebhookUrlOptions {
  /** Allows `http:`. Defaults to `NODE_ENV !== "production"`. */
  allowHttp?: boolean;
  /** Resolves a host name to its addresses. Defaults to the system resolver. */
  resolveHost?: ResolveHost;
}

/**
 * Checks that a webhook URL may be called: `https:` (and `http:` outside
 * production), no credentials, and a host that is - and resolves only to -
 * public addresses (no loopback, private, link-local, CGNAT or metadata
 * ranges). Runs when an endpoint is saved and again before every attempt,
 * since DNS can change. Server-only.
 *
 * @returns `null` when the URL may be called, else why not.
 */
export const checkWebhookUrl = async (
  raw: string,
  {
    allowHttp = process.env.NODE_ENV !== "production",
    resolveHost = resolveHostAddresses,
  }: CheckWebhookUrlOptions = {},
): Promise<null | WebhookUrlError> => {
  if (raw.length > WEBHOOK_LIMITS.urlMaxLength) return "invalid_url";

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return "invalid_url";
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return "invalid_url";
  }
  if (url.protocol === "http:" && !allowHttp) return "insecure_protocol";
  if (url.username || url.password) return "invalid_url";

  const hostname = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!hostname) return "invalid_url";
  if (isIP(hostname) !== 0) {
    return isPublicIpAddress(hostname) ? null : "private_address";
  }
  if (
    !hostname.includes(".") ||
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal")
  ) {
    return "private_address";
  }
  if (!canResolveHosts()) return null;

  let addresses: string[];
  try {
    addresses = await resolveHost(hostname);
  } catch {
    return "dns_failed";
  }
  if (addresses.length === 0) return "dns_failed";

  return addresses.every(address => isPublicIpAddress(address))
    ? null
    : "private_address";
};

/** The host of a stored webhook URL, for lists and logs - never the path, which often holds a token. */
export const webhookUrlHost = (raw: string): string => {
  try {
    return new URL(raw).host;
  } catch {
    return "";
  }
};
