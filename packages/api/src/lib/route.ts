import type { RouteConfig, RouteHandler } from "@hono/zod-openapi";
import type { Context, MiddlewareHandler } from "hono";
import type { ZodError } from "zod";

import { createRoute as createRouteHono } from "@hono/zod-openapi";

import type { EnvVitNode } from "../middlewares/global.middleware";
import type { AdminAccessPolicy } from "./admin-access";
import type { PermissionStaffType } from "./permission-staff";
import type {
  AdminStaffPermissionRef,
  ModeratorStaffPermissionRef,
  StaffPermissionRef,
} from "./staff-permissions";

import { captchaMiddleware } from "../middlewares/captcha.middleware";
import { pluginMiddleware } from "../middlewares/plugin.middleware";
import { siteOfflineGuard } from "../middlewares/site-offline.middleware";
import { termsAcceptanceGuard } from "../middlewares/terms-acceptance.middleware";
import {
  ADMIN_ACCESS_METADATA_VERSION,
  adminAccessGuard,
  adminAccessMetadata,
  assertAdminAccessDeclaration,
  markAdminPolicyGuard,
  markModeratorGuard,
  markRouteHandler,
  markRouteStart,
  setRouteAdminAccess,
  withCustomAdminAccess,
} from "./admin-access";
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

/**
 * Every non-read route outside `/admin/` that does not enforce the Terms
 * acceptance policy, as sorted `METHOD /path` labels. Use it in a test to keep
 * new member writes from skipping the policy by accident: each exemption
 * should be deliberate and listed.
 */
export const findWriteRoutesExemptFromTerms = (hono: {
  routes: readonly MountedRoute[];
}): string[] => {
  const guarded = new Map<string, boolean>();
  for (const { handler, method, path } of hono.routes) {
    if (
      method === "ALL" ||
      READ_METHODS.has(method.toLowerCase()) ||
      isAdminApiPath(path)
    ) {
      continue;
    }
    const label = `${method} ${path}`;
    const handlerFn = unwrapHandler(handler);
    const isGuard =
      typeof handlerFn === "function" &&
      termsGuards.has(handlerFn as MiddlewareHandler);
    guarded.set(label, (guarded.get(label) ?? false) || isGuard);
  }

  return [...guarded]
    .filter(([, isGuarded]) => !isGuarded)
    .map(([label]) => label)
    .sort();
};

/**
 * Every route under an `admin` path segment without an `adminStaffPermission`
 * guard, as sorted `METHOD /path` labels. Use it in a test (core and the
 * bundled plugins do) to keep an admin API from shipping an unguarded route.
 */
export const findAdminRoutesWithoutStaffPermission = (hono: {
  routes: readonly MountedRoute[];
}): string[] => {
  const guarded = new Map<string, boolean>();

  for (const { handler, method, path } of hono.routes) {
    if (method === "ALL" || !isAdminApiPath(path)) continue;

    const label = `${method} ${path}`;
    const handlerFn = unwrapHandler(handler);
    const isGuard =
      typeof handlerFn === "function" &&
      staffPermissionGuards.has(handlerFn as MiddlewareHandler);
    guarded.set(label, (guarded.get(label) ?? false) || isGuard);
  }

  return [...guarded]
    .filter(([, isGuarded]) => !isGuarded)
    .map(([label]) => label)
    .sort();
};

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

/**
 * A route's AdminCP policy: one of the two, never both. Every route under an
 * `admin` path segment must declare one, or the API refuses to start.
 */
export type AdminRoutePolicyOption =
  | {
      /**
       * An AdminCP decision that is not a single staff permission: `root`,
       * `session` (every administrator, with a reason) or `custom` (an
       * `authorize(c)` run after validation). See {@link AdminAccessPolicy}.
       */
      adminAccess: AdminAccessPolicy;
      adminStaffPermission?: undefined;
    }
  | {
      adminAccess?: undefined;
      /**
       * Requires an admin with this staff permission; anyone else gets `403`.
       * The simplest AdminCP policy, and the right one for most routes.
       *
       * A reference from `defineStaffPermissions` (`staffPermissions.admin.posts.canEdit`),
       * checked against the plugin that declares it - another plugin's reference
       * guards with that plugin's permission.
       */
      adminStaffPermission?: AdminStaffPermissionRef;
    };

/** What `buildRoute` accepts besides its AdminCP policy. */
export interface BuildRouteBaseOptions<
  P extends string,
  R extends BuildRouteConfig<P>,
> {
  /**
   * Keeps the route working for everyone while the site is offline. Without
   * it, a visitor who is not staff gets `503 { error: "site_offline" }`. Set
   * it on what an offline site still needs: signing in, webhooks, cron, and
   * reads the offline page itself makes. Routes under `/admin/` and routes
   * with `adminStaffPermission` are never blocked. Defaults to `false`.
   */
  allowWhenOffline?: boolean;
  /** The Hono handler, typed from `route`: `c.req.valid(...)` and `c.json(...)` follow its schemas. */
  handler: RouteHandler<R & { path: P }, EnvVitNode>;
  hook?: RouteValidationHook;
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

/** What `buildRoute` accepts. */
export type BuildRouteOptions<
  P extends string,
  R extends BuildRouteConfig<P>,
> = AdminRoutePolicyOption & BuildRouteBaseOptions<P, R>;

/**
 * Defines one typed API route. Plugins call the bound version from
 * `bindApiPlugin`, which supplies `pluginId`.
 *
 * The route is tagged with its plugin for OpenAPI and runs behind middleware
 * that sets `c.get("plugin")`, then the offline-site guard (see
 * `allowWhenOffline`), then the Terms acceptance policy (see
 * `termsAcceptance`), then the admin and moderator staff-permission
 * guards and the captcha check when requested, then the route's own
 * `middleware`.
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
  adminAccess: declaredAdminAccess,
  allowWhenOffline = false,
  moderatorStaffPermission,
  termsAcceptance,
}: BuildRouteOptions<P, R> & {
  pluginId: Plugin;
}): Route<Plugin, R & { path: P }> => {
  const tags = [pluginTag(pluginId), ...(route.tags ?? [])];
  const adminAccess =
    declaredAdminAccess === undefined
      ? undefined
      : assertAdminAccessDeclaration(declaredAdminAccess, {
          hasStaffPermission: adminStaffPermission !== undefined,
          label: `${pluginId} ${route.method.toUpperCase()} ${route.path}`,
        });
  const isAdminPolicy =
    adminStaffPermission !== undefined || adminAccess !== undefined;

  // The first middleware marks where this route's chain starts, so the
  // startup check can tell a built route from a raw handler on the same path.
  const middleware: MiddlewareHandler[] = [
    markRouteStart(pluginMiddleware(pluginId)),
  ];

  if (!allowWhenOffline && !isAdminPolicy) {
    middleware.push(siteOfflineGuard);
  }

  if (
    !isAdminPolicy &&
    resolveRouteTermsAcceptance(route.method, termsAcceptance) === "enforce"
  ) {
    const guard: MiddlewareHandler = async (c, next) =>
      await termsAcceptanceGuard(c, next);
    termsGuards.add(guard);
    middleware.push(guard);
  }

  if (adminStaffPermission) {
    const guard = markAdminPolicyGuard(
      staffPermissionGuard("admin", adminStaffPermission),
      {
        kind: "permission",
        permission: staffPermissionArgs(adminStaffPermission),
        version: ADMIN_ACCESS_METADATA_VERSION,
      },
    );
    staffPermissionGuards.add(guard);
    middleware.push(guard);
  }

  if (adminAccess) {
    middleware.push(adminAccessGuard(adminAccess));
  }

  if (moderatorStaffPermission) {
    middleware.push(
      markModeratorGuard(
        staffPermissionGuard("moderator", moderatorStaffPermission),
      ),
    );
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
    // A fresh function per route, marked as its final handler; a custom
    // policy decides inside it, after validation and before the handler.
    handler: markRouteHandler(
      adminAccess?.kind === "custom"
        ? withCustomAdminAccess(
            adminAccess.authorize,
            handler as (c: Context) => unknown,
          )
        : async (c: Context) => await (handler as (c: Context) => unknown)(c),
    ) as Route<Plugin, R & { path: P }>["handler"],
    ...(hook ? { hook } : {}),
    pluginId,
  };

  if (adminStaffPermission) {
    setRouteAdminAccess(built, {
      kind: "permission",
      permission: staffPermissionArgs(adminStaffPermission),
      version: ADMIN_ACCESS_METADATA_VERSION,
    });
  } else if (adminAccess) {
    setRouteAdminAccess(built, adminAccessMetadata(adminAccess));
  }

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
