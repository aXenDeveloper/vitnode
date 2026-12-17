/*
 * The member setup screen's path and messages. Their own module because
 * `routes.tsx` imports them and is read by the build in Node.
 */

/** The two-factor setup screen's path (internal, without a locale prefix). */
export const TWO_FACTOR_SETUP_PATH = "/two-factor/setup";

export const TWO_FACTOR_SETUP_NAMESPACES = [
  "core.auth.mfa_required",
  "core.auth.settings.two_factor",
  "core.global",
] as const;
