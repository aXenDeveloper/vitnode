import type { Context } from "hono";

import type {
  ContentInvalidationInput,
  ContentInvalidationMode,
} from "../cache";

import { CONFIG } from "../../lib/config";
import {
  SERVICE_SECRET_ENV,
  serviceSecretSenderKey,
} from "../../lib/service-secrets.server";
import { contentInvalidationTags } from "../cache";

/** The path a front end mounts if it wants to be told. */
export const CONTENT_REVALIDATE_PATH = "/api/vitnode/content/revalidate";

/** Requests older than this are refused. Replaying one is harmless anyway. */
export const CONTENT_REVALIDATE_MAX_SKEW_MS = 5 * 60 * 1000;

export const CONTENT_REVALIDATE_TIMESTAMP_HEADER = "x-vitnode-timestamp";

/** Two attempts, then give up and let the tag live out its own lifetime. */
const ATTEMPTS = 2;
const RETRY_DELAY_MS = 250;

export interface ContentRevalidationRequest extends ContentInvalidationInput {
  mode: ContentInvalidationMode;
}

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "[::1]", "localhost"]);

const warned = new Set<string>();

const warnOnce = (c: Context, key: string, message: string): void => {
  if (warned.has(key)) return;
  warned.add(key);
  void log(c, message, "warn");
};

const isSafeOrigin = (origin: string): boolean => {
  if (CONFIG.node_development) return true;

  try {
    const url = new URL(origin);

    return (
      url.protocol === "https:" ||
      (url.protocol === "http:" && LOOPBACK_HOSTS.has(url.hostname))
    );
  } catch {
    return false;
  }
};

const sleep = async (ms: number): Promise<void> =>
  await new Promise(resolve => setTimeout(resolve, ms));

const originsFor = (c: Context): string[] =>
  c.get("core")?.contentRevalidateOrigins ?? [];

/**
 * Tells external front ends that a write expired some content cache tags, by
 * POSTing the request to `{origin}/api/vitnode/content/revalidate` on every
 * origin in the install's `content.revalidateOrigins`. Server-only; the
 * engine calls it after a scheduled publish/unpublish runs and after a
 * hide/unhide that changes public reachability.
 *
 * Best effort and never throws: each origin gets two attempts (a `403` or a
 * redirect is not retried), authenticated with `VITNODE_REVALIDATION_SECRET`
 * as a bearer token and a timestamp header. Redirects are never followed, so
 * the key reaches only the configured origin. Nothing is sent when the write
 * expired no tags, no origin is configured, or there is no usable
 * revalidation key - then `delivered` stays `0`, never a false success.
 * Outside development, only `https` origins (or `http` on localhost) are
 * notified. A failed delivery never rolls back the write that caused it.
 */
export const dispatchContentRevalidation = async (
  c: Context,
  input: ContentRevalidationRequest,
): Promise<{
  /** How many origins were posted to. `0` means there was nothing to tell. */
  attempted: number;
  /** How many accepted it. Anything less than `attempted` is a partial. */
  delivered: number;
}> => {
  if (contentInvalidationTags(input).length === 0) {
    return { attempted: 0, delivered: 0 };
  }

  return await postToOrigins(c, JSON.stringify(input));
};

/**
 * The body {@link dispatchSiteSettingsRevalidation} posts: the site's
 * General settings changed, so every page that rendered them, and the web
 * app's own copies of them, must go.
 */
export const SITE_SETTINGS_REVALIDATION = {
  kind: "site-settings",
  mode: "immediate",
} as const;

/**
 * Tells external front ends that AdminCP → System → General was saved, on the
 * same endpoint, secret and rules as {@link dispatchContentRevalidation}.
 * Best effort and never throws. Server-only.
 */
export const dispatchSiteSettingsRevalidation = async (
  c: Context,
): Promise<{ attempted: number; delivered: number }> =>
  await postToOrigins(c, JSON.stringify(SITE_SETTINGS_REVALIDATION));

/**
 * The body {@link dispatchSiteNavigationRevalidation} posts: the published
 * menus changed, so every page that rendered them must go. A web app that
 * predates it answers `400` and keeps its pages until they expire.
 */
export const SITE_NAVIGATION_REVALIDATION = {
  kind: "site-navigation",
  mode: "immediate",
} as const;

/**
 * Tells external front ends that AdminCP → System → Navigation was saved, on
 * the same endpoint, secret and rules as {@link dispatchContentRevalidation}.
 * Best effort and never throws. Server-only.
 */
export const dispatchSiteNavigationRevalidation = async (
  c: Context,
): Promise<{ attempted: number; delivered: number }> =>
  await postToOrigins(c, JSON.stringify(SITE_NAVIGATION_REVALIDATION));

/**
 * The body {@link dispatchLegalRevalidation} posts: a legal document version
 * was announced, so every page that rendered a current legal document must go.
 */
export const LEGAL_REVALIDATION = {
  kind: "legal-documents",
  mode: "immediate",
} as const;

/**
 * Tells external front ends that a Terms of Service or Privacy Policy version
 * was announced. Best effort and never throws: a delayed signal only delays
 * cache eviction, never activation, which is derived from timestamps.
 * Server-only.
 */
export const dispatchLegalRevalidation = async (
  c: Context,
): Promise<{ attempted: number; delivered: number }> =>
  await postToOrigins(c, JSON.stringify(LEGAL_REVALIDATION));

const postToOrigins = async (
  c: Context,
  body: string,
): Promise<{ attempted: number; delivered: number }> => {
  // Not logged: no configured origin is the default, not a misconfiguration.
  // A front end that wants to be told says so through `content.revalidateOrigins`.
  const origins = originsFor(c);
  if (origins.length === 0) return { attempted: 0, delivered: 0 };

  const secret = serviceSecretSenderKey("revalidation");
  if (!secret) {
    warnOnce(
      c,
      "secret",
      `Not notifying content.revalidateOrigins: ${SERVICE_SECRET_ENV.revalidation} is not set or not valid. See AdminCP → System → Debug.`,
    );

    return { attempted: origins.length, delivered: 0 };
  }

  // One origin failing must not stop the others: they are separate deployments
  // with separate caches, and a stale page on one is not a reason for a stale
  // page on all of them. Posted side by side, so a slow origin and its retry
  // delay the request once rather than once per origin.
  const results = await Promise.all(
    origins.map(async origin => {
      if (!isSafeOrigin(origin)) {
        warnOnce(
          c,
          `origin:${origin}`,
          `Not notifying ${origin}: content.revalidateOrigins must use https (plain http only for localhost), because the request carries the revalidation key.`,
        );

        return false;
      }

      return await post(c, origin, body, secret);
    }),
  );

  return {
    attempted: origins.length,
    delivered: results.filter(Boolean).length,
  };
};

const post = async (
  c: Context,
  origin: string,
  body: string,
  secret: string,
): Promise<boolean> => {
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch(
        new URL(CONTENT_REVALIDATE_PATH, origin).toString(),
        {
          body,
          headers: {
            authorization: `Bearer ${secret}`,
            "content-type": "application/json",
            // Stamped per attempt, so a retry is not refused for being old.
            [CONTENT_REVALIDATE_TIMESTAMP_HEADER]: String(Date.now()),
          },
          method: "POST",
          // The request carries the key: a redirect must not forward it.
          redirect: "manual",
        },
      );

      if (response.ok) return true;

      // An opaque or 3xx answer is a redirect we refused to follow. Retrying
      // would only be redirected again.
      if (
        response.type === "opaqueredirect" ||
        (response.status >= 300 && response.status < 400)
      ) {
        void log(
          c,
          `${origin} answered with a redirect, which is not followed. List the final origin in content.revalidateOrigins.`,
        );

        return false;
      }

      // A 403 is a misconfigured secret, and retrying will not fix it.
      if (response.status === 403) {
        void log(
          c,
          `${origin} refused the revalidation: the revalidation key does not match. Check ${SERVICE_SECRET_ENV.revalidation} on both sides.`,
        );

        return false;
      }

      void log(c, `${origin} answered ${response.status}.`);
    } catch (error) {
      void log(
        c,
        `${origin} could not be reached: ${error instanceof Error ? error.message : "unknown error"}`,
      );
    }

    if (attempt < ATTEMPTS) await sleep(RETRY_DELAY_MS);
  }

  return false;
};

/**
 * Logging is itself best effort: it writes to the database, so it can fail for
 * the same reasons the request did.
 */
const log = async (
  c: Context,
  message: string,
  level: "error" | "warn" = "error",
): Promise<void> => {
  const text = `[content-revalidate] ${message}`;

  try {
    await c.get("log")?.[level](text);
  } catch {
    // The logger writes to the database, so it can fail for the same reason the
    // request did. The console is the only place left.
    // oxlint-disable-next-line no-console
    console.error(text);
  }
};
