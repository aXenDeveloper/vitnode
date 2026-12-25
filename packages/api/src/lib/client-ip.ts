import type { Context } from "hono";

import { isIP } from "node:net";

import { CONFIG } from "@/lib/config";
import {
  FORWARDED_SIGNATURE_HEADER,
  resolveForwardedIpSecret,
  verifyForwardedFor,
} from "@/lib/fetcher/forwarded-signature.server";
import {
  FORWARDED_IP_FALLBACK,
  resolveVisitorIp,
} from "@/lib/fetcher/request-context";

const UNKNOWN_CLIENT_IP = "127.0.0.1";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const nonEmptyString = (value: unknown): string | undefined =>
  typeof value === "string" && value.length > 0 ? value : undefined;

const hasRequestIP = (
  value: Record<string, unknown>,
): value is Record<string, unknown> & {
  requestIP: (request: Request) => unknown;
} => typeof value.requestIP === "function";

const nodeSocketAddress = (
  env: Record<string, unknown>,
): string | undefined => {
  const incoming = env.incoming;
  if (!isRecord(incoming)) return undefined;

  const socket = incoming.socket;
  if (!isRecord(socket)) return undefined;

  return nonEmptyString(socket.remoteAddress);
};

const bunSocketAddress = (
  env: Record<string, unknown>,
  request: Request,
): string | undefined => {
  // Bun hands `fetch` its `Server` itself, so that is what `c.env` is in an app
  // served by `export default { fetch }`. Other hosts wrap it as `{ server }`.
  const server = isRecord(env.server) ? env.server : env;
  if (!hasRequestIP(server)) return undefined;

  try {
    // Called on the server: a detached `requestIP` throws `ERR_INVALID_THIS`.
    const info = server.requestIP(request);

    return isRecord(info) ? nonEmptyString(info.address) : undefined;
  } catch {
    return undefined;
  }
};

const denoSocketAddress = (
  env: Record<string, unknown>,
): string | undefined => {
  const remoteAddr = env.remoteAddr;

  return isRecord(remoteAddr) ? nonEmptyString(remoteAddr.hostname) : undefined;
};

const hostSocketAddress = (env: Record<string, unknown>): string | undefined =>
  nonEmptyString(env.clientAddress);

const socketAddress = (c: Context): string | undefined => {
  const env: unknown = c.env;
  if (!isRecord(env)) return undefined;

  return (
    nodeSocketAddress(env) ??
    bunSocketAddress(env, c.req.raw) ??
    denoSocketAddress(env) ??
    hostSocketAddress(env)
  );
};

const proxiedAddress = (c: Context): string | undefined => {
  const address = resolveVisitorIp({
    forwardedFor: c.req.header("x-forwarded-for"),
    socketAddress: socketAddress(c),
    trustedProxyHops: CONFIG.trustedProxyHops,
  });

  return address && isIP(address) ? address : socketAddress(c);
};

const signedForwardedAddress = (c: Context): string | undefined => {
  const secret = resolveForwardedIpSecret();
  const forwardedFor = c.req.header("x-forwarded-for");
  const signature = c.req.header(FORWARDED_SIGNATURE_HEADER);
  if (!secret || !forwardedFor || !signature) return undefined;

  // Each trusted proxy between the web server and this API appends one address
  // to the chain the web server signed.
  let signed = forwardedFor;
  for (
    let appended = 0;
    !verifyForwardedFor({ forwardedFor: signed, secret, signature });
    appended++
  ) {
    const lastComma = signed.lastIndexOf(",");
    if (appended >= CONFIG.trustedProxyHops || lastComma === -1)
      return undefined;
    signed = signed.slice(0, lastComma).trimEnd();
  }

  const closestHop = signed.split(",").at(-1)?.trim();

  return closestHop && closestHop !== FORWARDED_IP_FALLBACK && isIP(closestHop)
    ? closestHop
    : undefined;
};

export const resolveClientIp = (c: Context): string => {
  // Reused once resolved: Bun knows the peer of the original request only, and
  // the body limit may have replaced it since.
  const resolved: unknown = c.get("ipAddress");

  return (
    nonEmptyString(resolved) ??
    signedForwardedAddress(c) ??
    proxiedAddress(c) ??
    UNKNOWN_CLIENT_IP
  );
};

export const clientIpMiddleware = async (
  c: Context,
  next: () => Promise<void>,
) => {
  c.set("ipAddress", resolveClientIp(c));

  await next();
};
