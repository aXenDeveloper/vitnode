import type { MiddlewareHandler } from "hono";

import { describeError } from "../lib/error-details";
import { retryAfterSeconds } from "../lib/site-status";
import {
  canBypassSiteOffline,
  loadSiteStatus,
} from "../lib/site-status.server";

let reportedUnreadable = false;

/** Once per process: the guard runs on almost every request. */
const reportUnreadable = (error: unknown): void => {
  if (reportedUnreadable) return;
  reportedUnreadable = true;
  // oxlint-disable-next-line no-console
  console.error(
    `[VitNode] The site status does not load, so the site counts as online: ${describeError(error)}`,
  );
};

/**
 * Answers `503 { error: "site_offline" }` while the site is offline, unless
 * the caller may use the offline site (see `canBypassSiteOffline`) or the
 * request passed the AdminCP session check. A
 * status that fails to load counts as online, so the lookup never takes every
 * route down with it. `buildRoute` adds it to every route that does not set
 * `allowWhenOffline`.
 */
export const siteOfflineGuard: MiddlewareHandler = async (c, next) => {
  if (c.get("admin")) return await next();

  const status = await loadSiteStatus(c).catch((error: unknown) => {
    reportUnreadable(error);

    return null;
  });
  if (!status?.offline || (await canBypassSiteOffline(c))) return await next();

  const retryAfter = retryAfterSeconds(status.opensAt);
  if (retryAfter) c.header("Retry-After", String(retryAfter));
  c.header("Cache-Control", "no-store");

  return c.json({ error: "site_offline" }, 503);
};
