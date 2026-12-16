import { createHmac, timingSafeEqual } from "node:crypto";

import {
  serviceSecretSenderKey,
  serviceSecretVerifierKeys,
} from "@/lib/service-secrets.server";

export const FORWARDED_SIGNATURE_HEADER = "x-vitnode-forwarded-signature";

export const FORWARDED_SIGNATURE_MAX_AGE_MS = 5 * 60 * 1000;

const SIGNING_KEY_CONTEXT = "vitnode:forwarded-ip";

/**
 * The key the SSR process signs forwarded IPs with:
 * `VITNODE_INTERNAL_API_SECRET` (or the shared `CRON_SECRET` in legacy mode).
 * `undefined` when forwarding is off - the API then falls back to its
 * trusted-proxy rules.
 */
export const resolveForwardedIpSecret = (): string | undefined =>
  serviceSecretSenderKey("internal");

/**
 * The keys the API accepts a forwarded-IP signature from: the active key,
 * plus the previous one until its deadline.
 */
export const resolveForwardedIpVerifierKeys = (now = Date.now()): string[] =>
  serviceSecretVerifierKeys("internal", { now });

// Derived once per secret rather than on every signed or verified request -
// every SSR API call does both. A handful of entries covers an active and a
// previous key during a rotation; anything beyond that starts over.
const MAX_CACHED_SIGNING_KEYS = 4;
const cachedSigningKeys = new Map<string, Buffer>();

const signingKey = (secret: string): Buffer => {
  let key = cachedSigningKeys.get(secret);
  if (!key) {
    if (cachedSigningKeys.size >= MAX_CACHED_SIGNING_KEYS) {
      cachedSigningKeys.clear();
    }
    key = createHmac("sha256", secret).update(SIGNING_KEY_CONTEXT).digest();
    cachedSigningKeys.set(secret, key);
  }

  return key;
};

const digest = ({
  forwardedFor,
  secret,
  timestamp,
}: {
  forwardedFor: string;
  secret: string;
  timestamp: number;
}): Buffer =>
  createHmac("sha256", signingKey(secret))
    .update(`${timestamp}.${forwardedFor}`)
    .digest();

export const signForwardedFor = ({
  forwardedFor,
  now = Date.now(),
  secret,
}: {
  forwardedFor: string;
  now?: number;
  secret: string;
}): string =>
  `${now}.${digest({ forwardedFor, secret, timestamp: now }).toString("hex")}`;

export const verifyForwardedFor = ({
  forwardedFor,
  now = Date.now(),
  secret,
  signature,
}: {
  forwardedFor: string;
  now?: number;
  secret: string;
  signature: string;
}): boolean => {
  const [rawTimestamp, rawDigest, ...rest] = signature.split(".");
  if (!rawTimestamp || !rawDigest || rest.length > 0) return false;

  const timestamp = Number(rawTimestamp);
  if (!Number.isSafeInteger(timestamp)) return false;
  if (Math.abs(now - timestamp) > FORWARDED_SIGNATURE_MAX_AGE_MS) return false;

  const expected = digest({ forwardedFor, secret, timestamp });
  const received = Buffer.from(rawDigest, "hex");

  return (
    received.length === expected.length && timingSafeEqual(received, expected)
  );
};
