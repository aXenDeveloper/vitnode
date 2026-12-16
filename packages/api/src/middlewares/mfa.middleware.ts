import type { MiddlewareHandler } from "hono";

import { MFA_ERROR_CODES } from "../lib/mfa/errors";
import { needsMfaEnrollment } from "../lib/mfa/policy.server";
import { isAdminApiPath } from "../lib/route-metadata";
import { assertIdentityConfirmed } from "../models/identity-confirmation";

/**
 * Answers `403 { code: "IDENTITY_CONFIRMATION_REQUIRED", methods }` until a
 * member with two-factor sign-in confirms it is them. `buildRoute` adds it to
 * routes with `confirmIdentity`.
 */
export const identityConfirmationGuard: MiddlewareHandler = async (c, next) => {
  await assertIdentityConfirmed(c);
  await next();
};

/**
 * Answers `403 { code: "MFA_ENROLLMENT_REQUIRED" }` while the signed-in
 * member's role requires two-factor sign-in and they have not set it up.
 * Guests and AdminCP paths pass through: AdminCP sessions are checked once for
 * every admin route. `buildRoute` adds it wherever the Terms policy applies.
 */
export const mfaEnrollmentGuard: MiddlewareHandler = async (c, next) => {
  const user = c.get("user") as
    | null
    | undefined
    | { id: number; roleId: number };
  if (!user || isAdminApiPath(c.req.path)) return await next();
  if (!(await needsMfaEnrollment(c, { admin: false, user }))) {
    return await next();
  }

  c.header("Cache-Control", "no-store");

  return c.json({ code: MFA_ERROR_CODES.enrollmentRequired }, 403);
};
