import type { PushSubscriptionKeys } from "./encrypt";
import type { VapidKeys } from "./vapid";

import { toBase64Url, utf8 } from "./encoding";
import { encryptPushPayload } from "./encrypt";
import { createVapidAuthorization } from "./vapid";

/**
 * The push services browsers subscribe with: Chrome, Edge (FCM and WNS),
 * Firefox, Safari. The API only stores and calls endpoints on these hosts, so
 * a crafted subscription cannot make the server POST to an internal address.
 */
const PUSH_SERVICE_HOSTS = [
  "fcm.googleapis.com",
  "android.googleapis.com",
  "push.services.mozilla.com",
  "notify.windows.com",
  "push.apple.com",
] as const;

/**
 * Whether `endpoint` is an `https` URL of a known push service (or a subdomain
 * of one) on the default port.
 */
export const isAllowedPushEndpoint = (endpoint: string): boolean => {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port !== "" || url.username) {
    return false;
  }

  return PUSH_SERVICE_HOSTS.some(
    host => url.hostname === host || url.hostname.endsWith(`.${host}`),
  );
};

/** How soon a push service should deliver: `high` wakes a sleeping phone. */
export type PushUrgency = "high" | "low" | "normal" | "very-low";

/**
 * What became of one send. `gone`: the subscription expired or was revoked
 * (`404`/`410`), delete it. `rejected`: the push service will never accept
 * this request as it is (`400`, `403`, `413`, a redirect). `retry`: a temporary
 * failure (`429`, `5xx`, network).
 */
export interface PushSendOutcome {
  status: number;
  type: "gone" | "rejected" | "retry" | "sent";
}

/** A stored subscription, as the browser described it. */
export interface WebPushTarget {
  endpoint: string;
  keys: PushSubscriptionKeys;
}

const TOPIC_LENGTH = 32;
const AUTHORIZATION_REUSE_MS = 60 * 60 * 1000;

/**
 * A `Topic` header value for any key: push services allow at most 32
 * characters of the base64url alphabet, so the key is hashed.
 */
export const pushTopicOf = async (key: string): Promise<string> =>
  toBase64Url(
    new Uint8Array(await crypto.subtle.digest("SHA-256", utf8(key))),
  ).slice(0, TOPIC_LENGTH);

const outcomeOf = (status: number): PushSendOutcome => {
  if (status >= 200 && status < 300) return { status, type: "sent" };
  if (status === 404 || status === 410) return { status, type: "gone" };
  if (status === 429 || status >= 500) return { status, type: "retry" };

  return { status, type: "rejected" };
};

/**
 * Encrypts `payload` for one subscription and POSTs it to its push service
 * (RFC 8030) with VAPID authorization. Never throws for a push service answer
 * or a network failure: they come back as a {@link PushSendOutcome}.
 *
 * @throws `TypeError` when the endpoint is not an allowed push service, or the
 * keys or payload are invalid; whatever `authorization` throws.
 */
export const sendWebPush = async ({
  authorization,
  fetch: fetchImpl = globalThis.fetch,
  payload,
  target,
  topic,
  ttlSeconds,
  urgency = "normal",
}: {
  /** From {@link createPushAuthorizer}, shared by sends to the same service. */
  authorization: (audience: string) => Promise<string>;
  fetch?: typeof globalThis.fetch;
  payload: string;
  target: WebPushTarget;
  /** Replaces an undelivered message with the same topic on the push service. */
  topic?: string;
  /** How long the push service keeps an undelivered message, in seconds. */
  ttlSeconds: number;
  urgency?: PushUrgency;
}): Promise<PushSendOutcome> => {
  if (!isAllowedPushEndpoint(target.endpoint)) {
    throw new TypeError("Not a known push service endpoint.");
  }
  const [body, vapid] = await Promise.all([
    encryptPushPayload({ keys: target.keys, payload }),
    authorization(new URL(target.endpoint).origin),
  ]);

  try {
    const response = await fetchImpl(target.endpoint, {
      body,
      headers: {
        authorization: vapid,
        "content-encoding": "aes128gcm",
        "content-type": "application/octet-stream",
        ttl: String(ttlSeconds),
        urgency,
        ...(topic ? { topic } : {}),
      },
      method: "POST",
      // Workers reject "error". An unfollowed redirect comes back as `rejected`.
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
    });
    await response.body?.cancel();

    return outcomeOf(response.status);
  } catch {
    return { status: 0, type: "retry" };
  }
};

/**
 * Signs VAPID tokens once per push service origin and reuses them for an hour,
 * well inside their 12-hour lifetime.
 */
export const createPushAuthorizer = ({
  keys,
  subject,
}: {
  keys: VapidKeys;
  subject: string;
}): ((audience: string) => Promise<string>) => {
  const cache = new Map<
    string,
    { expiresAt: number; value: Promise<string> }
  >();

  return async audience => {
    const cached = cache.get(audience);
    if (cached && cached.expiresAt > Date.now()) return await cached.value;

    const value = createVapidAuthorization({ audience, keys, subject });
    cache.set(audience, {
      expiresAt: Date.now() + AUTHORIZATION_REUSE_MS,
      value,
    });
    void value.catch(() => cache.delete(audience));

    return await value;
  };
};
