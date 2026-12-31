import type { Context, MiddlewareHandler } from "hono";
import type { RateLimiterAbstract } from "rate-limiter-flexible";

import { getCookie } from "hono/cookie";
import { routePath } from "hono/route";
import { isIP } from "node:net";
import RateLimiterMemory from "rate-limiter-flexible/lib/RateLimiterMemory.js";
import RateLimiterRedis from "rate-limiter-flexible/lib/RateLimiterRedis.js";
import RateLimiterRes from "rate-limiter-flexible/lib/RateLimiterRes.js";

import type { CacheClient } from "@/lib/cache";

import { isWorkerdRuntime } from "@/ws/runtime";

import { CONFIG } from "../lib/config";
import {
  RATE_LIMITER_KEY_PREFIXES,
  type RateLimiterCategory,
  type RateLimiterConfig,
  type ResolvedRateLimiterOptions,
  resolveRateLimiterConfig,
  usesLegacyRateLimiterOptions,
} from "./rate-limiter-config";
import { RateLimiterWorkerMemory } from "./rate-limiter-worker-memory";

export const createRateLimiter = ({
  keyPrefix,
  storeClient,
  ...options
}: ResolvedRateLimiterOptions & {
  keyPrefix: string;
  storeClient?: CacheClient | null;
}): RateLimiterAbstract => {
  // With a Redis client the counters are shared across all instances, so rate
  // limits hold up behind a load balancer. `insuranceLimiter` falls back to
  // in-memory limiting if Redis becomes unavailable, so requests keep flowing.
  if (storeClient) {
    return new RateLimiterRedis({
      storeClient,
      // `rate-limiter-flexible` sniffs the client library from the store
      // client's constructor name, which node-redis does not expose. Without
      // this it assumes ioredis and calls a command that doesn't exist.
      useRedisPackage: true,
      keyPrefix,
      ...options,
      insuranceLimiter: new RateLimiterMemory({ keyPrefix, ...options }),
    });
  }

  return isWorkerdRuntime()
    ? new RateLimiterWorkerMemory({ keyPrefix, ...options })
    : new RateLimiterMemory({ keyPrefix, ...options });
};

export const rateLimitKey = (ipAddress: string): string => {
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ipAddress);
  if (mapped) return mapped[1];
  if (isIP(ipAddress) !== 6) return ipAddress;

  const [head, tail = ""] = ipAddress.toLowerCase().split("::");
  const headGroups = head ? head.split(":") : [];
  const tailGroups = tail ? tail.split(":") : [];
  const groups = ipAddress.includes("::")
    ? [
        ...headGroups,
        ...Array<string>(8 - headGroups.length - tailGroups.length).fill("0"),
        ...tailGroups,
      ]
    : headGroups;

  return `${groups
    .slice(0, 4)
    .map(group => group.replace(/^0+(?=.)/, ""))
    .join(":")}::/64`;
};

const AUTH_RATE_LIMITED_PATHS = [
  "/@vitnode/core/users/sign_in",
  "/@vitnode/core/users/sign_in/cancel-deletion",
  "/@vitnode/core/users/sign_in/mfa",
  "/@vitnode/core/users/sign_in/mfa/rotation",
  "/@vitnode/core/users/mfa/totp/setup",
  "/@vitnode/core/users/mfa/totp/enable",
  "/@vitnode/core/users/mfa/totp/disable",
  "/@vitnode/core/users/mfa/recovery-codes",
  "/@vitnode/core/users/mfa/totp/change/confirm",
  "/@vitnode/core/users/mfa/confirm",
  "/@vitnode/core/users/mfa/confirm/passkey",
  "/@vitnode/core/admin/mfa/totp/setup",
  "/@vitnode/core/admin/mfa/totp/enable",
  "/@vitnode/core/admin/mfa/confirm",
  "/@vitnode/core/admin/mfa/confirm/passkey",
  "/@vitnode/core/users/sign_up",
  "/@vitnode/core/users/reset-password",
  "/@vitnode/core/users/verify-email",
  "/@vitnode/core/users/verify-email/resend",
  "/@vitnode/core/users/change-password",
  "/@vitnode/core/users/passkeys/sign-in",
  "/@vitnode/core/users/passkeys/admin-sign-in",
  "/@vitnode/core/users/me/account-deletion",
] as const;

const AUTH_RATE_LIMITED_PATTERNS = [
  /\/@vitnode\/core\/users\/sso\/[^/]+\/link$/,
  /\/@vitnode\/core\/users\/sso\/pending\/[^/]+\/(?:email|confirm)$/,
] as const;

const READ_METHODS = new Set(["GET", "HEAD"]);

const PAYMENT_WEBHOOK_PATH = /\/@vitnode\/core\/payments\/webhooks\/[^/]+$/;

const AUTO_TRANSLATE_LOOKUP_PATH = "/@vitnode/core/content/translations/lookup";

/** A page view beacon: a reader opening a page, so it counts as a read. */
const CONTENT_VIEW_PATH = "/@vitnode/core/content/views";

const AUTO_TRANSLATE_REQUEST_PATH =
  "/@vitnode/core/content/translations/request";

export const rateLimiterCategoriesFor = (
  method: string,
  path: string,
): RateLimiterCategory[] => {
  if (method === "OPTIONS") return ["safety"];
  if (
    READ_METHODS.has(method) ||
    (method === "POST" &&
      (path.endsWith(AUTO_TRANSLATE_LOOKUP_PATH) ||
        path.endsWith(CONTENT_VIEW_PATH)))
  ) {
    return ["safety", "read"];
  }
  if (method === "POST" && PAYMENT_WEBHOOK_PATH.test(path)) return ["safety"];

  const categories: RateLimiterCategory[] = ["safety", "write"];
  if (
    method === "POST" &&
    (AUTH_RATE_LIMITED_PATHS.some(authPath => path.endsWith(authPath)) ||
      AUTH_RATE_LIMITED_PATTERNS.some(pattern => pattern.test(path)))
  ) {
    categories.push("auth");
  }
  if (
    (method === "POST" || method === "PATCH") &&
    path.includes("/content/") &&
    !path.includes("/admin/") &&
    !path.endsWith(AUTO_TRANSLATE_REQUEST_PATH)
  ) {
    categories.push("contentWrite");
  }

  return categories;
};

export const RATE_LIMIT_RESPONSE_HEADERS = [
  "Retry-After",
  "X-RateLimit-Category",
] as const;

export const exposeRateLimitHeaders = (
  exposeHeaders: readonly string[] = [],
): string[] => {
  const exposed = new Set(exposeHeaders.map(header => header.toLowerCase()));

  return [
    ...exposeHeaders,
    ...RATE_LIMIT_RESPONSE_HEADERS.filter(
      header => !exposed.has(header.toLowerCase()),
    ),
  ];
};

const PER_USER_CATEGORIES = new Set<RateLimiterCategory>([
  "contentWrite",
  "read",
  "write",
]);

type RateLimitSubject = "ip" | "user";

interface RateLimitIdentity {
  key: string;
  subject: RateLimitSubject;
}

const ipIdentity = (c: Context): RateLimitIdentity => ({
  key: rateLimitKey(c.get("ipAddress")),
  subject: "ip",
});

const userRateLimitKey = (userId: number): string => `user:${userId}`;

const rateLimiterResOf = (rejection: unknown): RateLimiterRes | undefined =>
  rejection instanceof RateLimiterRes ? rejection : undefined;

const CATEGORY_HEADER_VALUES: Record<RateLimiterCategory, string> = {
  safety: "safety",
  read: "read",
  write: "write",
  auth: "auth",
  contentWrite: "content-write",
};

const DYNAMIC_SEGMENT =
  /^(?:\d+|[\da-f]{16,}|[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})$/i;
const MAX_TEMPLATE_SEGMENTS = 12;

const isDynamicSegment = (segment: string): boolean =>
  DYNAMIC_SEGMENT.test(segment) ||
  segment.length > 32 ||
  /[^\w.@-]/.test(segment) ||
  (segment.length >= 8 && /\d/.test(segment) && /[a-z]/i.test(segment));

export const rateLimitPathTemplate = (path: string): string =>
  path
    .split("/")
    .slice(0, MAX_TEMPLATE_SEGMENTS + 1)
    .map(segment => (segment && isDynamicSegment(segment) ? ":param" : segment))
    .join("/");

const requestPathTemplate = (c: Context): string => {
  const route = routePath(c, -1);

  return route && !route.includes("*")
    ? route
    : rateLimitPathTemplate(c.req.path);
};

const KNOWN_METHODS = new Set([
  "DELETE",
  "GET",
  "HEAD",
  "OPTIONS",
  "PATCH",
  "POST",
  "PUT",
]);

interface CategoryLimiter {
  category: RateLimiterCategory;
  duration: number;
  limiter: RateLimiterAbstract;
  points: number;
}

interface RateLimiterMiddlewareOptions {
  sessionCookieName: string;
  storeClient?: CacheClient | null;
}

/**
 * Counts a request against the content write budget. `buildRoute` adds it to
 * the routes with `rateLimit: "contentWrite"`, whose path doesn't say that they
 * write content.
 */
export const contentWriteRateLimitGuard: MiddlewareHandler = async (
  c,
  next,
) => {
  const refused = await c.get("rateLimitContentWrite")?.();
  if (refused) return refused;

  await next();
};

export const rateLimiterMiddleware = (
  config: RateLimiterConfig | undefined,
  { sessionCookieName, storeClient }: RateLimiterMiddlewareOptions,
): {
  identified: MiddlewareHandler;
  preflight: MiddlewareHandler;
  requests: MiddlewareHandler;
} => {
  const resolved = resolveRateLimiterConfig(config);
  const perUser = config?.perUser ?? true;

  if (usesLegacyRateLimiterOptions(config)) {
    // oxlint-disable-next-line no-console
    console.warn(
      `\x1b[34m[VitNode]\x1b[0m \x1b[33mDeprecated:\x1b[0m top-level \`rateLimiter\` options (points, duration, ...) now configure \`rateLimiter.safety\`, the cap on every request. Move them there.`,
    );
  }

  if (CONFIG.node_development) {
    const skip: MiddlewareHandler = async (_c, next) => {
      await next();
    };

    return { preflight: skip, requests: skip, identified: skip };
  }

  const store = storeClient ? "redis" : "memory";
  const build = (category: RateLimiterCategory): CategoryLimiter => ({
    category,
    duration: resolved[category].duration,
    points: resolved[category].points,
    limiter: createRateLimiter({
      ...resolved[category],
      keyPrefix: RATE_LIMITER_KEY_PREFIXES[category],
      storeClient,
    }),
  });
  const limiters: Record<RateLimiterCategory, CategoryLimiter> = {
    safety: build("safety"),
    read: build("read"),
    write: build("write"),
    auth: build("auth"),
    contentWrite: build("contentWrite"),
  };

  const retryAfterOf = (
    { duration }: CategoryLimiter,
    res: RateLimiterRes | undefined,
  ) => Math.ceil((res?.msBeforeNext ?? duration * 1000) / 1000);

  const logFirstRefusal = (
    c: Context,
    limiter: CategoryLimiter,
    subject: RateLimitSubject,
    res: RateLimiterRes | undefined,
    status: number,
  ) => {
    if (res?.consumedPoints !== limiter.points + 1) return;

    // oxlint-disable-next-line no-console
    console.warn(
      `\x1b[34m[VitNode]\x1b[0m \x1b[33mRate limit exceeded\x1b[0m: ${JSON.stringify(
        {
          category: CATEGORY_HEADER_VALUES[limiter.category],
          subject,
          method: KNOWN_METHODS.has(c.req.method) ? c.req.method : "OTHER",
          path: requestPathTemplate(c),
          status,
          retryAfter: retryAfterOf(limiter, res),
          store,
        },
      )}`,
    );
  };

  // A limiter that throws (a broken store, a runtime the library trips on) is
  // not a visitor over their limit. Refusing them would turn every such fault
  // into a 429 for everyone, so the request goes through and the fault is
  // reported, once per process to keep a persistent one out of every request.
  let limiterFaultReported = false;
  const reportLimiterFault = (limiter: CategoryLimiter, error: unknown) => {
    if (limiterFaultReported) return;
    limiterFaultReported = true;

    // oxlint-disable-next-line no-console
    console.error(
      `\x1b[34m[VitNode]\x1b[0m \x1b[31mRate limiter failed\x1b[0m (category: ${CATEGORY_HEADER_VALUES[limiter.category]}, store: ${store}); requests are let through while it fails. Further failures are not logged.`,
      error,
    );
  };

  const reject = (
    c: Context,
    limiter: CategoryLimiter,
    subject: RateLimitSubject,
    res: RateLimiterRes,
  ) => {
    // Reply with JSON (not plain text) so clients that expect a JSON body
    // don't choke while parsing, and advertise when to retry via the standard
    // `Retry-After` header.
    const retryAfter = retryAfterOf(limiter, res);
    const [retryAfterHeader, categoryHeader] = RATE_LIMIT_RESPONSE_HEADERS;

    logFirstRefusal(c, limiter, subject, res, 429);

    c.header(retryAfterHeader, `${retryAfter}`);
    c.header(categoryHeader, CATEGORY_HEADER_VALUES[limiter.category]);

    return c.json({ error: "Too Many Requests", retryAfter }, 429);
  };

  const consume = async (
    c: Context,
    categories: RateLimiterCategory[],
    { key, subject }: RateLimitIdentity,
  ) => {
    // Each phase has already selected the categories for this identity.
    for (const category of categories) {
      try {
        // In order: the first limit hit answers, and the later ones keep their points.
        // react-doctor-disable-next-line react-doctor/async-await-in-loop
        await limiters[category].limiter.consume(key);
      } catch (rejection) {
        // `rate-limiter-flexible` rejects with a `RateLimiterRes` when the
        // limit is hit; anything else is the limiter failing.
        const res = rateLimiterResOf(rejection);
        if (!res) {
          reportLimiterFault(limiters[category], rejection);
          continue;
        }

        return reject(c, limiters[category], subject, res);
      }
    }

    return undefined;
  };

  const carriesSession = (c: Context): boolean =>
    perUser && !!getCookie(c, sessionCookieName);

  return {
    preflight: async (c, next) => {
      if (c.req.method === "OPTIONS") {
        const limiter = limiters.safety;

        try {
          await limiter.limiter.consume(ipIdentity(c).key);
        } catch (rejection) {
          const res = rateLimiterResOf(rejection);
          if (res) {
            logFirstRefusal(c, limiter, "ip", res, 204);
          } else {
            reportLimiterFault(limiter, rejection);
          }
        }
      }

      await next();
    },
    requests: async (c, next) => {
      if (c.req.method !== "OPTIONS") {
        const categories = rateLimiterCategoriesFor(c.req.method, c.req.path);
        const rejected = await consume(
          c,
          carriesSession(c)
            ? categories.filter(category => !PER_USER_CATEGORIES.has(category))
            : categories,
          ipIdentity(c),
        );
        if (rejected) return rejected;
      }

      await next();
    },
    identified: async (c, next) => {
      c.set("rateLimitContentWrite", async () => {
        const userId = perUser ? c.get("user")?.id : undefined;

        return await consume(
          c,
          ["contentWrite"],
          userId === undefined
            ? ipIdentity(c)
            : { key: userRateLimitKey(userId), subject: "user" },
        );
      });

      if (c.req.method !== "OPTIONS" && carriesSession(c)) {
        const userId = c.get("user")?.id;
        const rejected = await consume(
          c,
          rateLimiterCategoriesFor(c.req.method, c.req.path).filter(category =>
            PER_USER_CATEGORIES.has(category),
          ),
          userId === undefined
            ? ipIdentity(c)
            : { key: userRateLimitKey(userId), subject: "user" },
        );
        if (rejected) return rejected;
      }

      await next();
    },
  };
};
