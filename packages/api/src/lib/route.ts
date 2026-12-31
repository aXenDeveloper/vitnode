import type { RouteConfig, RouteHandler } from "@hono/zod-openapi";
import type { Context, MiddlewareHandler } from "hono";
import type { ZodError } from "zod";

import { createRoute as createRouteHono } from "@hono/zod-openapi";

import type { EnvVitNode } from "../middlewares/global.middleware";
import type { PermissionStaffType } from "./permission-staff";
import type {
  AdminStaffPermissionRef,
  ModeratorStaffPermissionRef,
  StaffPermissionRef,
} from "./staff-permissions";

import { captchaMiddleware } from "../middlewares/captcha.middleware";
import {
  identityConfirmationGuard,
  mfaEnrollmentGuard,
} from "../middlewares/mfa.middleware";
import { pluginMiddleware } from "../middlewares/plugin.middleware";
import { contentWriteRateLimitGuard } from "../middlewares/rate-limiter.middleware";
import { readOnlyGuard } from "../middlewares/read-only.middleware";
import { siteOfflineGuard } from "../middlewares/site-offline.middleware";
import { termsAcceptanceGuard } from "../middlewares/terms-acceptance.middleware";
import { assertStaffPermission } from "./check-staff-permission";
import { pluginTag } from "./openapi-tags";
import { isAdminApiPath, setRouteStaffPermissions } from "./route-metadata";
import { staffPermissionArgs } from "./staff-permissions";

/**
 * Runs after request validation, as `@hono/zod-openapi`'s hook. Return a
 * `Response` to answer a failed validation yourself; return nothing for the
 * default handling.
 */
export type RouteValidationHook = (
  result: { error: ZodError; success: false } | { success: true },
  c: Context,
) => Promise<Response | undefined> | Response | undefined;

const staffPermissionGuards = new WeakSet<MiddlewareHandler>();

/** How a route treats members who have not accepted the required Terms. */
export type RouteTermsAcceptance = "enforce" | "exempt";

const READ_METHODS = new Set(["get", "head", "options"]);

/** The policy a route ends up with: its own, else `enforce` for every non-read method. */
export const resolveRouteTermsAcceptance = (
  method: string,
  declared: RouteTermsAcceptance | undefined,
): RouteTermsAcceptance =>
  declared ?? (READ_METHODS.has(method.toLowerCase()) ? "exempt" : "enforce");

/** One wrapper per guarded route, so the all-routes check can tell guarded routes apart. */
const termsGuards = new WeakSet<MiddlewareHandler>();

const staffPermissionGuard = (
  type: PermissionStaffType,
  ref: StaffPermissionRef,
): MiddlewareHandler => {
  if (ref.staffType !== type) {
    throw new Error(
      `${type}StaffPermission received the ${ref.staffType} permission ${ref.plugin}:${ref.module}:${ref.permission}.`,
    );
  }
  const { module, permission, plugin } = ref;

  return async (c, next) => {
    await assertStaffPermission(c, { type, plugin, module, permission });
    await next();
  };
};

interface MountedRoute {
  handler: unknown;
  method: string;
  path: string;
}

const unwrapHandler = (handler: unknown): unknown =>
  typeof handler === "function" && "__COMPOSED_HANDLER" in handler
    ? unwrapHandler(handler.__COMPOSED_HANDLER)
    : handler;

/** `METHOD /path` labels of the `isGuardable` routes no handler of `guards` covers. */
const findUnguardedRoutes = (
  routes: readonly MountedRoute[],
  guards: WeakSet<MiddlewareHandler>,
  isGuardable: (route: MountedRoute) => boolean,
): string[] => {
  const guarded = new Map<string, boolean>();
  for (const route of routes) {
    if (route.method === "ALL" || !isGuardable(route)) continue;

    const label = `${route.method} ${route.path}`;
    const handlerFn = unwrapHandler(route.handler);
    const isGuard =
      typeof handlerFn === "function" &&
      guards.has(handlerFn as MiddlewareHandler);
    guarded.set(label, (guarded.get(label) ?? false) || isGuard);
  }

  return [...guarded]
    .filter(([, isGuarded]) => !isGuarded)
    .map(([label]) => label)
    .sort();
};

/**
 * Every non-read route outside `/admin/` that does not enforce the Terms
 * acceptance policy, as sorted `METHOD /path` labels. Use it in a test to keep
 * new member writes from skipping the policy by accident: each exemption
 * should be deliberate and listed.
 */
export const findWriteRoutesExemptFromTerms = (hono: {
  routes: readonly MountedRoute[];
}): string[] =>
  findUnguardedRoutes(
    hono.routes,
    termsGuards,
    ({ method, path }) =>
      !READ_METHODS.has(method.toLowerCase()) && !isAdminApiPath(path),
  );

/**
 * Every route under an `admin` path segment without an `adminStaffPermission`
 * guard, as sorted `METHOD /path` labels. Use it in a test (core and the
 * bundled plugins do) to keep an admin API from shipping an unguarded route.
 */
export const findAdminRoutesWithoutStaffPermission = (hono: {
  routes: readonly MountedRoute[];
}): string[] =>
  findUnguardedRoutes(hono.routes, staffPermissionGuards, ({ path }) =>
    isAdminApiPath(path),
  );

/** A `@hono/zod-openapi` route definition, plus VitNode's own options. */
export type BuildRouteConfig<P extends string> = Omit<RouteConfig, "path"> & {
  /** Relative to the module, with OpenAPI-style params, e.g. `/{id}`. Also the fetcher's `path`. */
  path: P;
  /**
   * Requires a valid captcha token in the `x-vitnode-captcha-token` header
   * when the app has a captcha configured; answers `400` otherwise. Callers
   * pass it as the fetcher's `captchaToken`. No effect without a captcha config.
   */
  withCaptcha?: boolean;
};

/** What `buildRoute` accepts. */
export interface BuildRouteOptions<
  P extends string,
  R extends BuildRouteConfig<P>,
> {
  /**
   * Requires an admin with this staff permission; anyone else gets `403`.
   * Paths containing `/admin/` already require an admin session, but this is
   * the only per-permission check, so every admin route should set it.
   *
   * A reference from `defineStaffPermissions` (`staffPermissions.admin.posts.canEdit`),
   * checked against the plugin that declares it - another plugin's reference
   * guards with that plugin's permission.
   */
  adminStaffPermission?: AdminStaffPermissionRef;
  /**
   * Keeps the route working for everyone while the site is offline. Without
   * it, a visitor who is not staff gets `503 { error: "site_offline" }`. Set
   * it on what an offline site still needs: signing in, webhooks, cron, and
   * reads the offline page itself makes. Routes under `/admin/` and routes
   * with `adminStaffPermission` are never blocked. Defaults to `false`.
   */
  allowWhenOffline?: boolean;
  /**
   * Keeps the route working for everyone while the site is read-only
   * (`readOnly` in the API config). Without it, anyone who is not an admin
   * gets `403 { code: "SITE_READ_ONLY" }`. Defaults to `true` for `GET`, `HEAD`
   * and `OPTIONS` and for routes with `termsAcceptance: "exempt"` (signing in
   * and up, recovery, webhooks, cron, counters), and to `false` for every other
   * route, so plugin, Content Engine and AI writes are covered without opting
   * in. Routes under `/admin/` and routes with `adminStaffPermission` are never
   * blocked.
   */
  allowWhenReadOnly?: boolean;
  /**
   * Asks a member with two-factor sign-in to confirm it is them before the
   * route runs: anyone who has not used a second factor in this session within
   * 10 minutes gets `403 { code: "IDENTITY_CONFIRMATION_REQUIRED", methods }`.
   * In the browser the fetcher then shows the "Confirm it's you" dialog and
   * sends the request again. Members without two-factor sign-in pass through.
   *
   * Set it on actions that give away the account or cannot be undone. Under
   * `/admin/` it checks the AdminCP session. When only part of a route is
   * sensitive, call `assertIdentityConfirmed` in the handler instead.
   * Defaults to `false`.
   */
  confirmIdentity?: boolean;
  /** The Hono handler, typed from `route`: `c.req.valid(...)` and `c.json(...)` follow its schemas. */
  handler: RouteHandler<R & { path: P }, EnvVitNode>;
  hook?: RouteValidationHook;
  /**
   * Whether a member whose role requires two-factor sign-in must have set it
   * up to use the route; `"enforce"` answers
   * `403 { code: "MFA_ENROLLMENT_REQUIRED" }` until they do. Defaults to the
   * route's `termsAcceptance` policy, so every write is covered. Exempt only
   * what setting it up needs.
   */
  mfaEnrollment?: "enforce" | "exempt";
  /**
   * Requires a signed-in member who is a moderator with this staff permission;
   * anyone else gets `403`. Checked against the member's site session, so use
   * it on public routes, not under `/admin/`. A grant scoped to selected
   * resources does not pass: check those in the handler with
   * `assertStaffPermission` and a `resource`.
   *
   * A moderator reference from `defineStaffPermissions`, checked against the
   * plugin that declares it.
   */
  moderatorStaffPermission?: ModeratorStaffPermissionRef;
  /**
   * `"contentWrite"` also counts the request against `rateLimiter.contentWrite`.
   * Set it on a route that writes public content outside `/content/`, such as
   * one that creates a record together with something else. Routes under
   * `/content/` count by themselves.
   */
  rateLimit?: "contentWrite";
  route: R;
  /**
   * Whether a signed-in member must have accepted the required Terms of
   * Service version to use the route. `"enforce"` answers
   * `403 { code: "TERMS_ACCEPTANCE_REQUIRED", effectiveVersion }` until they
   * do; `"exempt"` lets them through. Defaults to `"enforce"` for every
   * method except `GET`, `HEAD` and `OPTIONS`, so plugin and Content Engine
   * writes are covered without opting in.
   *
   * Exempt only what a member must still reach while acceptance is pending:
   * signing in and out, recovery, accepting the Terms, personal-data export,
   * account deletion, and harmless counters that guests can call too. Set
   * `"enforce"` on a `GET` that exposes a protected member feature. Guests,
   * routes under `/admin/` and sites with no effective Terms version are
   * never blocked.
   */
  termsAcceptance?: RouteTermsAcceptance;
}

/**
 * Defines one typed API route. Plugins call the bound version from
 * `bindApiPlugin`, which supplies `pluginId`.
 *
 * The route is tagged with its plugin for OpenAPI and runs behind middleware
 * that sets `c.get("plugin")`, then the offline-site guard (see
 * `allowWhenOffline`), then the read-only guard (see `allowWhenReadOnly`),
 * then the Terms acceptance and two-factor policies (see `termsAcceptance` and
 * `mfaEnrollment`), then the admin and moderator
 * staff-permission guards, the identity confirmation (see `confirmIdentity`)
 * and the captcha check when requested, then the route's own `middleware`.
 *
 * @example
 * ```ts
 * import { z } from "@hono/zod-openapi";
 *
 * import { buildRoute } from "@/builders";
 * import { staffPermissions } from "@/staff-permissions";
 *
 * export const showPostRoute = buildRoute({
 *   adminStaffPermission: staffPermissions.admin.posts.canView,
 *   route: {
 *     method: "get",
 *     path: "/{id}",
 *     request: { params: z.object({ id: z.string() }) },
 *     responses: {
 *       200: {
 *         content: { "application/json": { schema: z.object({ title: z.string() }) } },
 *         description: "The post",
 *       },
 *     },
 *   },
 *   handler: c => c.json({ title: c.req.valid("param").id }, 200),
 * });
 * ```
 */
export const buildRoute = <
  Plugin extends string,
  P extends string,
  R extends BuildRouteConfig<P>,
>({
  route,
  handler,
  hook,
  pluginId,
  adminStaffPermission,
  allowWhenOffline = false,
  allowWhenReadOnly,
  confirmIdentity = false,
  mfaEnrollment,
  moderatorStaffPermission,
  rateLimit,
  termsAcceptance,
}: BuildRouteOptions<P, R> & {
  pluginId: Plugin;
}): Route<Plugin, R & { path: P }> => {
  const tags = [pluginTag(pluginId), ...(route.tags ?? [])];

  const middleware: MiddlewareHandler[] = [pluginMiddleware(pluginId)];

  if (rateLimit === "contentWrite") middleware.push(contentWriteRateLimitGuard);

  if (!allowWhenOffline && !adminStaffPermission) {
    middleware.push(siteOfflineGuard);
  }

  const termsPolicy = resolveRouteTermsAcceptance(
    route.method,
    termsAcceptance,
  );
  const worksReadOnly =
    allowWhenReadOnly ??
    (READ_METHODS.has(route.method.toLowerCase()) || termsPolicy === "exempt");
  if (!adminStaffPermission && !worksReadOnly) middleware.push(readOnlyGuard);

  if (!adminStaffPermission && termsPolicy === "enforce") {
    const guard: MiddlewareHandler = async (c, next) =>
      await termsAcceptanceGuard(c, next);
    termsGuards.add(guard);
    middleware.push(guard);
  }

  if (!adminStaffPermission && (mfaEnrollment ?? termsPolicy) === "enforce") {
    middleware.push(mfaEnrollmentGuard);
  }

  if (adminStaffPermission) {
    const guard = staffPermissionGuard("admin", adminStaffPermission);
    staffPermissionGuards.add(guard);
    middleware.push(guard);
  }

  if (moderatorStaffPermission) {
    middleware.push(
      staffPermissionGuard("moderator", moderatorStaffPermission),
    );
  }

  if (confirmIdentity) {
    middleware.push(identityConfirmationGuard);
  }

  if (route.withCaptcha) {
    middleware.push(captchaMiddleware());
  }

  if (Array.isArray(route.middleware)) {
    middleware.push(...route.middleware);
  } else if (route.middleware) {
    middleware.push(route.middleware);
  }

  const built: Route<Plugin, R & { path: P }> = {
    route: createRouteHono({
      // `route` is spread first on purpose: `tags` and `middleware` already
      // merge the route's own values, so letting the spread win would drop
      // `pluginMiddleware` and the staff-permission guard.
      ...route,
      tags,
      middleware,
    }),
    handler: handler as Route<Plugin, R & { path: P }>["handler"],
    ...(hook ? { hook } : {}),
    pluginId,
  };

  if (adminStaffPermission || moderatorStaffPermission) {
    setRouteStaffPermissions(built, {
      admin: adminStaffPermission && staffPermissionArgs(adminStaffPermission),
      moderator:
        moderatorStaffPermission &&
        staffPermissionArgs(moderatorStaffPermission),
    });
  }

  return built;
};

/** A built route, ready for `buildModule`'s `routes`. */
export interface Route<
  Plugin extends string = string,
  R extends RouteConfig = RouteConfig,
> {
  handler: (...args: unknown[]) => Promise<Response> | Response;
  hook?: RouteValidationHook;
  pluginId: Plugin;
  route: R;
}
