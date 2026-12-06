import type { Context } from "hono";

import { createHash } from "node:crypto";

import { resolveClientIp } from "../../lib/client-ip";
import { rateLimitKey } from "../../middlewares/rate-limiter.middleware";

/**
 * How long repeat views of one record by the same reader are ignored. A
 * reader coming back after it counts again.
 */
export const CONTENT_VIEW_REPEAT_WINDOW_SECONDS = 30 * 60;

/**
 * Crawlers, link previews, monitors and HTTP libraries. Most of them never run
 * the page's JavaScript and so never send the beacon; this catches the
 * headless ones that do, and anything posting to the route by hand.
 */
const BOT_USER_AGENT =
  /bot\b|bot\/|crawl|spider|slurp|scrap|preview|headless|lighthouse|pagespeed|phantomjs|puppeteer|playwright|selenium|python-|python\/|curl\/|wget\/|go-http-client|okhttp|axios\/|node-fetch|undici|java\/|libwww|httpclient|facebookexternalhit|embedly|whatsapp|monitor|uptime|pingdom|validator|feedfetcher|archiver/i;

/**
 * Whether a request must not count as a view: a missing or bot user agent, or
 * a speculative prefetch the reader never saw.
 */
export const isUncountedViewRequest = ({
  purpose,
  userAgent,
}: {
  /** `Sec-Purpose` or `Purpose` header. */
  purpose: string | undefined;
  userAgent: string | undefined;
}): boolean => {
  if (purpose && /prefetch|prerender/i.test(purpose)) return true;
  const agent = userAgent?.trim();

  return !agent || BOT_USER_AGENT.test(agent);
};

/**
 * Who a view is from, for the repeat window: the member's id, or for a guest
 * a truncated hash of their network (an IPv6 /64) and user agent - guests
 * behind one address with different browsers still count apart. Nothing about
 * a guest is stored beyond the window.
 */
export const contentViewerKey = ({
  ipAddress,
  userAgent,
  userId,
}: {
  ipAddress: string;
  userAgent: string;
  userId: null | number;
}): string => {
  if (userId !== null) return `user:${userId}`;

  return `guest:${createHash("sha256")
    .update(`${rateLimitKey(ipAddress)}\n${userAgent}`)
    .digest("base64url")
    .slice(0, 32)}`;
};

/** {@link contentViewerKey} of the request. */
export const contentViewerKeyOf = (c: Context): string =>
  contentViewerKey({
    ipAddress: resolveClientIp(c),
    userAgent: c.req.header("user-agent") ?? "",
    userId: c.get("user")?.id ?? null,
  });
