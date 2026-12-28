import type { MiddlewareHandler } from "hono";

import { READ_ONLY_ERROR_CODE } from "../lib/read-only";
import { isReadOnlyForViewer } from "../lib/read-only.server";

/**
 * Answers `403 { code: "SITE_READ_ONLY" }` on a read-only site, unless an admin
 * is asking. `buildRoute` adds it to every write that does not set
 * `allowWhenReadOnly`.
 */
export const readOnlyGuard: MiddlewareHandler = async (c, next) => {
  if (!(await isReadOnlyForViewer(c))) return await next();

  c.header("Cache-Control", "no-store");

  return c.json({ code: READ_ONLY_ERROR_CODE }, 403);
};
