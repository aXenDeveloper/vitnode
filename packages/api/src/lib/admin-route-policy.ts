import type { AdminAccessMetadata } from "./admin-access";
import type { PermissionStaffCatalogEntry } from "./permission-staff";

import {
  adminPolicyOfHandler,
  describeAdminAccess,
  isModeratorGuard,
  isRouteHandler,
  isRouteStart,
} from "./admin-access";
import { isAdminApiPath } from "./route-metadata";

/** One mounted Hono route entry: a middleware or a handler, with its path. */
export interface MountedRouteEntry {
  handler: unknown;
  method: string;
  path: string;
}

export type AdminRoutePolicyProblem =
  /** Two policy guards for one method and path: a route registered twice. */
  | "duplicate"
  /** A policy guard on a path outside the `admin` tree. */
  | "moderator_guard"
  /** A permission reference no installed plugin declares. */
  | "outside_admin"
  /** A handler on the path that is not part of a route built with `buildRoute`. */
  | "undeclared"
  /** An AdminCP path with no policy at all. */
  | "unguarded_registration"
  /** A `moderatorStaffPermission` guard under `/admin/`. */
  | "unknown_permission";

export interface AdminRoutePolicyIssue {
  /** `METHOD /path` as mounted. */
  label: string;
  /** The policy found, when there was one. */
  policy?: string;
  problem: AdminRoutePolicyProblem;
}

export interface AdminRoutePolicyEntry {
  label: string;
  policy: AdminAccessMetadata;
}

const unwrap = (handler: unknown): unknown =>
  typeof handler === "function" && "__COMPOSED_HANDLER" in handler
    ? unwrap((handler as { __COMPOSED_HANDLER: unknown }).__COMPOSED_HANDLER)
    : handler;

const declaresPermission = (
  catalog: readonly PermissionStaffCatalogEntry[],
  {
    module,
    permission,
    plugin,
  }: { module: string; permission: string; plugin: string },
): boolean =>
  catalog
    .find(entry => entry.pluginId === plugin)
    ?.admin[module]?.some(entry => entry.permission === permission) ?? false;

/**
 * Checks every route of a mounted Hono tree against the AdminCP contract,
 * once, before the app serves anything. Pure: it reads only the route table
 * and the permission catalog, and never calls a handler.
 *
 * - Every method and path under an `admin` segment needs exactly one policy
 *   guard (`adminStaffPermission` or `adminAccess`).
 * - A handler on an AdminCP path that is not part of a route built with
 *   `buildRoute` is reported, even next to a guarded one.
 * - Policies outside the `admin` tree, moderator guards inside it, and
 *   permission references no installed plugin declares are reported.
 *
 * `catalog` omitted skips the reference check (a plugin validated without
 * the plugins it depends on).
 */
export const validateAdminRoutePolicies = (
  routes: readonly MountedRouteEntry[],
  { catalog }: { catalog?: readonly PermissionStaffCatalogEntry[] } = {},
): { issues: AdminRoutePolicyIssue[]; policies: AdminRoutePolicyEntry[] } => {
  const byLabel = new Map<
    string,
    { admin: boolean; entries: unknown[]; policies: AdminAccessMetadata[] }
  >();

  for (const { handler, method, path } of routes) {
    // `app.use` middleware is mounted for every method; it is not an operation.
    if (method === "ALL") continue;
    const label = `${method} ${path}`;
    const bucket = byLabel.get(label) ?? {
      admin: isAdminApiPath(path),
      entries: [],
      policies: [],
    };
    const fn = unwrap(handler);
    bucket.entries.push(fn);
    const policy = adminPolicyOfHandler(fn);
    if (policy) bucket.policies.push(policy);
    byLabel.set(label, bucket);
  }

  const issues: AdminRoutePolicyIssue[] = [];
  const policies: AdminRoutePolicyEntry[] = [];

  for (const [label, { admin, entries, policies: found }] of byLabel) {
    const [policy] = found;
    const described = policy ? describeAdminAccess(policy) : undefined;

    if (!admin) {
      if (policy)
        issues.push({ label, policy: described, problem: "outside_admin" });
      continue;
    }

    if (!policy) {
      issues.push({ label, problem: "undeclared" });
      continue;
    }
    if (found.length > 1) {
      issues.push({ label, policy: described, problem: "duplicate" });
      continue;
    }
    if (entries.some(isModeratorGuard)) {
      issues.push({ label, policy: described, problem: "moderator_guard" });
    }

    // Built routes are contiguous: a start marker, their middleware and
    // validators, then their final handler. Anything outside such a run was
    // registered by hand.
    let inside = false;
    let stray = false;
    for (const fn of entries) {
      if (isRouteStart(fn)) {
        inside = true;
        continue;
      }
      if (!inside) {
        stray = true;
        break;
      }
      if (isRouteHandler(fn)) inside = false;
    }
    if (stray || inside) {
      issues.push({
        label,
        policy: described,
        problem: "unguarded_registration",
      });
    }

    if (
      catalog &&
      policy.kind === "permission" &&
      !declaresPermission(catalog, policy.permission)
    ) {
      issues.push({ label, policy: described, problem: "unknown_permission" });
    }

    policies.push({ label, policy });
  }

  return {
    issues: issues.sort((a, b) => a.label.localeCompare(b.label)),
    policies: policies.sort((a, b) => a.label.localeCompare(b.label)),
  };
};

const FIX: Record<AdminRoutePolicyProblem, string> = {
  duplicate:
    "the same method and path is registered more than once; remove the duplicate route",
  moderator_guard:
    "moderatorStaffPermission checks the member's site session and never applies under /admin/; use adminStaffPermission",
  outside_admin:
    "an AdminCP policy on a route outside the admin tree; move the route under an admin module or drop the policy",
  undeclared:
    'declares no AdminCP policy; add adminStaffPermission, or adminAccess { kind: "root" | "session" | "custom" }',
  unguarded_registration:
    "a handler on this path was not built with buildRoute, so it bypasses the policy; build it with buildRoute",
  unknown_permission:
    "the permission is not declared by any installed plugin; check defineStaffPermissions and the installed plugins",
};

/** One line per issue: label, policy, and what to change. */
export const describeAdminRoutePolicyIssue = ({
  label,
  policy,
  problem,
}: AdminRoutePolicyIssue): string =>
  `${label}${policy ? ` (${policy})` : ""}: ${FIX[problem]}.`;

/** Thrown at startup when the mounted tree breaks the AdminCP contract. */
export class AdminRoutePolicyError extends Error {
  constructor(issues: readonly AdminRoutePolicyIssue[]) {
    super(
      `VitNode refused to start: ${issues.length} AdminCP route${issues.length === 1 ? "" : "s"} without a valid authorization policy.\n${issues
        .map(issue => `  - ${describeAdminRoutePolicyIssue(issue)}`)
        .join("\n")}\nRun "vitnode doctor" for details.`,
    );
    this.name = "AdminRoutePolicyError";
    this.issues = issues;
  }

  readonly issues: readonly AdminRoutePolicyIssue[];
}
