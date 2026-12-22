import type { PermissionsStaffArgs } from "@vitnode/api/lib/permission-staff";

import { notFound } from "@tanstack/react-router";

import { isAdminRequestError } from "@/views/admin/admin-request";

import type { AdminLoaderContext } from "./intl";
import type { AdminAccessState } from "./session-api";

import { hasAdminPermission } from "./state";

/** The loader context of a route inside the AdminCP shell. */
export interface AdminScreenContext extends AdminLoaderContext {
  adminAccess: AdminAccessState;
}

/**
 * Stops an AdminCP route's loader unless the admin holds the permission, so the
 * screen renders the not-found page instead. `plugin` defaults to
 * `@vitnode/core`. Pair it with the API route's own `adminStaffPermission`.
 *
 * @throws TanStack Router's `notFound()` without the permission.
 */
export const requireAdminPermission = (
  access: AdminAccessState,
  args: Omit<PermissionsStaffArgs, "plugin"> & { plugin?: string },
): void => {
  if (hasAdminPermission(access, args)) return;

  // TanStack Router's own control-flow signal - a typed value the router catches
  // and turns into the nearest `notFoundComponent`. Throwing it is what stops
  // the loader.
  // oxlint-disable-next-line typescript/only-throw-error
  throw notFound();
};

/**
 * A `.catch()` for the record an AdminCP route is about: the API's 403 or 404
 * renders the not-found page instead of the error page. Anything else is
 * rethrown.
 *
 * @throws TanStack Router's `notFound()`, or `error` itself.
 */
export const missingAdminRecord = (error: unknown): never => {
  if (
    isAdminRequestError(error) &&
    (error.status === 403 || error.status === 404)
  ) {
    // TanStack Router's own control-flow signal.
    // oxlint-disable-next-line typescript/only-throw-error
    throw notFound();
  }

  throw error;
};
