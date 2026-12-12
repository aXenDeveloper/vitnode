import type { MiddlewareHandler } from "hono";

import { assertNotBanned } from "../lib/moderation/ban-list.server";
import { isAdminApiPath } from "../lib/route-metadata";

const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Answers `403 { error: "banned" }` to a write (any method but `GET`, `HEAD`
 * and `OPTIONS`) by a signed-in member whose IP is on the ban list with
 * `scope: "all"`. Guests, reads, routes under `/admin/` and admins are never
 * blocked. `buildRoute` adds it to every route that does not set
 * `allowWhenBanned`.
 */
export const banWriteGuard: MiddlewareHandler = async (c, next) => {
  if (READ_METHODS.has(c.req.method) || isAdminApiPath(c.req.path)) {
    return await next();
  }
  const user = c.var.user;
  if (!user) return await next();

  await assertNotBanned(c, { stage: "write", user });
  await next();
};
