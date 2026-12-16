import type { Context, MiddlewareHandler } from "hono";

import { and, eq, inArray } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { core_roles } from "@/database/roles";

import type { RouteStaffPermission } from "./route-metadata";

import { findStaffUserRoleIds } from "./check-staff-permission";

/**
 * The authorization decision of an AdminCP route that is not a single staff
 * permission. A route under `/admin/` declares exactly one of
 * `adminStaffPermission` or `adminAccess`; the API refuses to start, and
 * `vitnode doctor` and `vitnode build` fail, when one has neither.
 *
 * - `root`: only someone holding a real root role, primary or secondary.
 *   Unrestricted staff entries do not count.
 * - `session`: every administrator with an AdminCP session, whatever their
 *   permissions. An intentional broad grant: say why in `reason`.
 * - `custom`: `authorize` runs after request validation and before the
 *   handler; only an explicit `true` lets the request through. It may throw
 *   an `HTTPException` (`404` for an invisible resource, say). Keep resource
 *   predicates in the write as well, for race safety.
 */
export type AdminAccessPolicy =
  | { authorize: AdminAccessAuthorize; id: string; kind: "custom" }
  | { kind: "root" }
  | { kind: "session"; reason: string };

/** A custom decision. Return `true` to allow; anything else refuses with `403`. */
export type AdminAccessAuthorize = (c: Context) => boolean | Promise<boolean>;

/** The serializable description of a route's AdminCP policy. Never a function. */
export type AdminAccessMetadata =
  | { id: string; kind: "custom"; version: 1 }
  | { kind: "permission"; permission: RouteStaffPermission; version: 1 }
  | { kind: "root"; version: 1 }
  | { kind: "session"; reason: string; version: 1 };

export const ADMIN_ACCESS_METADATA_VERSION = 1;

// Global symbols, not module state: the CLI, a plugin's `dist` and a second
// copy of this package must all recognise the same routes and guards.
const ADMIN_ACCESS = Symbol.for("vitnode.route.adminAccess");
const ROUTE_START = Symbol.for("vitnode.route.start");
const ROUTE_HANDLER = Symbol.for("vitnode.route.handler");
const MODERATOR_GUARD = Symbol.for("vitnode.route.moderatorGuard");

const mark = (target: object, key: symbol, value: unknown): void => {
  Object.defineProperty(target, key, { enumerable: false, value });
};

const read = <T>(target: unknown, key: symbol): T | undefined =>
  (typeof target === "object" || typeof target === "function") &&
  target !== null
    ? (target as Record<symbol, T | undefined>)[key]
    : undefined;

/** Attaches a route's policy to the built route object. */
export const setRouteAdminAccess = (
  route: object,
  metadata: AdminAccessMetadata,
): void => {
  mark(route, ADMIN_ACCESS, metadata);
};

/** A built route's AdminCP policy, as data. */
export const routeAdminAccess = (
  route: unknown,
): AdminAccessMetadata | undefined =>
  read<AdminAccessMetadata>(route, ADMIN_ACCESS);

/** Marks the middleware that enforces a route's AdminCP policy. */
export const markAdminPolicyGuard = (
  guard: MiddlewareHandler,
  metadata: AdminAccessMetadata,
): MiddlewareHandler => {
  mark(guard, ADMIN_ACCESS, metadata);

  return guard;
};

/** The policy a mounted handler enforces, when it is a policy guard. */
export const adminPolicyOfHandler = (
  handler: unknown,
): AdminAccessMetadata | undefined =>
  typeof handler === "function"
    ? read<AdminAccessMetadata>(handler, ADMIN_ACCESS)
    : undefined;

/** Marks the first middleware of a route built with `buildRoute`. */
export const markRouteStart = (fn: MiddlewareHandler): MiddlewareHandler => {
  mark(fn, ROUTE_START, true);

  return fn;
};

export const isRouteStart = (fn: unknown): boolean =>
  typeof fn === "function" && read<boolean>(fn, ROUTE_START) === true;

/** Marks the final handler of a route built with `buildRoute`. */
export const markRouteHandler = <T extends object>(fn: T): T => {
  mark(fn, ROUTE_HANDLER, true);

  return fn;
};

export const isRouteHandler = (fn: unknown): boolean =>
  typeof fn === "function" && read<boolean>(fn, ROUTE_HANDLER) === true;

/** Marks a `moderatorStaffPermission` guard, which never belongs under `/admin/`. */
export const markModeratorGuard = (
  guard: MiddlewareHandler,
): MiddlewareHandler => {
  mark(guard, MODERATOR_GUARD, true);

  return guard;
};

export const isModeratorGuard = (fn: unknown): boolean =>
  typeof fn === "function" && read<boolean>(fn, MODERATOR_GUARD) === true;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const CUSTOM_ID = /^[a-z0-9][a-z0-9._-]{0,63}$/;
export const ADMIN_ACCESS_REASON_MAX_LENGTH = 200;

/**
 * Checks a route's `adminAccess` at build time - for untyped JavaScript
 * callers too - and returns it typed.
 *
 * @throws When it is combined with `adminStaffPermission`, has an unknown
 * `kind`, a `session` without a short one-line `reason`, or a `custom`
 * without a stable `id` and an `authorize` function.
 */
export const assertAdminAccessDeclaration = (
  adminAccess: unknown,
  { hasStaffPermission, label }: { hasStaffPermission: boolean; label: string },
): AdminAccessPolicy => {
  const fail = (problem: string): never => {
    throw new Error(`${label}: ${problem}`);
  };
  if (hasStaffPermission) {
    fail(
      "declares both adminStaffPermission and adminAccess. Keep exactly one AdminCP policy.",
    );
  }
  if (!isRecord(adminAccess)) fail("adminAccess must be an object.");
  const policy = adminAccess as Record<string, unknown>;

  switch (policy.kind) {
    case "custom": {
      if (typeof policy.id !== "string" || !CUSTOM_ID.test(policy.id)) {
        fail(
          'adminAccess { kind: "custom" } needs a stable id: lowercase letters, digits, ".", "_" or "-", like "staff.update-entry".',
        );
      }
      if (typeof policy.authorize !== "function") {
        fail(
          'adminAccess { kind: "custom" } needs an authorize(c) function. A comment saying the handler checks access is not a policy.',
        );
      }

      return {
        authorize: policy.authorize as AdminAccessAuthorize,
        id: policy.id as string,
        kind: "custom",
      };
    }
    case "root":
      return { kind: "root" };
    case "session": {
      const reason = policy.reason;
      if (
        typeof reason !== "string" ||
        reason.trim() === "" ||
        reason.length > ADMIN_ACCESS_REASON_MAX_LENGTH ||
        /[\r\n]/.test(reason)
      ) {
        fail(
          `adminAccess { kind: "session" } needs a one-line reason of at most ${ADMIN_ACCESS_REASON_MAX_LENGTH} characters, saying why every administrator may call it.`,
        );
      }

      return { kind: "session", reason: (reason as string).trim() };
    }
    default:
      return fail(
        `adminAccess has an unknown kind ${JSON.stringify(policy.kind)}; use "root", "session" or "custom", or adminStaffPermission.`,
      );
  }
};

/** The policy as data, for metadata and diagnostics. */
export const adminAccessMetadata = (
  policy: AdminAccessPolicy,
): AdminAccessMetadata => {
  switch (policy.kind) {
    case "custom":
      return { id: policy.id, kind: "custom", version: 1 };
    case "root":
      return { kind: "root", version: 1 };
    case "session":
      return { kind: "session", reason: policy.reason, version: 1 };
  }
};

/** A stable label: `permission blog.posts.can_edit`, `root`, `session`, `custom staff.update-entry`. */
export const describeAdminAccess = (metadata: AdminAccessMetadata): string => {
  switch (metadata.kind) {
    case "custom":
      return `custom ${metadata.id}`;
    case "permission":
      return `permission ${metadata.permission.plugin}:${metadata.permission.module}.${metadata.permission.permission}`;
    case "root":
      return "root";
    case "session":
      return "session";
  }
};

const forbidden = () => new HTTPException(403, { message: "Forbidden" });

/** The administrator on this request's AdminCP session, or a `403`. */
export const requireAdminUser = (c: Context) => {
  const user = c.get("admin")?.user;
  if (!user) throw forbidden();

  return user;
};

/**
 * Whether the user holds a real root role, as primary or secondary role,
 * read live. An unrestricted staff entry is not a root role.
 */
export const holdsRootRole = async (
  c: Context,
  userId: number,
): Promise<boolean> => {
  const roleIds = await findStaffUserRoleIds(c, userId);
  if (!roleIds || roleIds.length === 0) return false;

  const [root] = await c
    .get("db")
    .select({ id: core_roles.id })
    .from(core_roles)
    .where(and(inArray(core_roles.id, roleIds), eq(core_roles.root, true)))
    .limit(1);

  return root !== undefined;
};

/** The guard of an `adminAccess` policy, run as route middleware. */
export const adminAccessGuard = (
  policy: AdminAccessPolicy,
): MiddlewareHandler =>
  markAdminPolicyGuard(async (c, next) => {
    const user = requireAdminUser(c);
    if (policy.kind === "root" && !(await holdsRootRole(c, user.id))) {
      throw forbidden();
    }
    await next();
  }, adminAccessMetadata(policy));

/**
 * Wraps a handler so a `custom` policy decides after validation and before
 * any side effect. A thrown error or anything but `true` never reaches the
 * handler.
 */
export const withCustomAdminAccess = <H extends (c: Context) => unknown>(
  authorize: AdminAccessAuthorize,
  handler: H,
): H =>
  (async (c: Context) => {
    requireAdminUser(c);
    // Typed as unknown on purpose: an untyped or careless authorize may return
    // a truthy non-boolean, and only an explicit `true` allows.
    const decision: unknown = await authorize(c);
    if (decision !== true) throw forbidden();

    return await handler(c);
  }) as H;
