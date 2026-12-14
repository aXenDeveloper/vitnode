import type { MiddlewareHandler } from "hono";

import { LEGAL_ERROR_CODES } from "../lib/legal";
import { loadTermsStanding } from "../lib/legal.server";
import { isAdminApiPath } from "../lib/route-metadata";

/**
 * Answers `403 { code: "TERMS_ACCEPTANCE_REQUIRED", effectiveVersion }` when
 * a signed-in member has not accepted the Terms of Service version the site
 * currently requires. Guests, AdminCP paths and sites without an effective
 * Terms version pass through unchanged.
 *
 * The standing is read from Postgres with the database clock on every
 * guarded request (memoized per request), never from a cache: a session that
 * was cleared before a `require` version became effective is blocked on its
 * next protected request. A request that passed this check just before a
 * version became effective finishes under the policy it started with.
 *
 * `buildRoute` adds it to every route whose `termsAcceptance` resolves to
 * `"enforce"` - by default every method other than `GET`, `HEAD` and
 * `OPTIONS`.
 */
export const termsAcceptanceGuard: MiddlewareHandler = async (c, next) => {
  const user = c.get("user") as null | undefined | { id: number };
  if (!user || isAdminApiPath(c.req.path)) return await next();

  const standing = await loadTermsStanding(c, user.id);
  if (standing.status !== "required") return await next();

  c.header("Cache-Control", "no-store");

  return c.json(
    {
      code: LEGAL_ERROR_CODES.termsAcceptanceRequired,
      effectiveVersion: standing.effectiveVersion,
    },
    403,
  );
};
