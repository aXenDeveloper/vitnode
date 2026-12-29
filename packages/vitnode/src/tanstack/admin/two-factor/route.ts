/*
 * The AdminCP setup screen's path and messages. Their own module because
 * `routes.tsx` imports them and is read by the build in Node.
 */

/** Where an admin who must still set up two-factor sign-in is sent. */
export const ADMIN_TWO_FACTOR_SETUP_PATH = "/admin/two-factor";

export const ADMIN_TWO_FACTOR_SETUP_NAMESPACES = [
  "admin.global",
  "core.auth.mfa_required",
  "core.auth.settings.two_factor",
  "core.global",
] as const;
