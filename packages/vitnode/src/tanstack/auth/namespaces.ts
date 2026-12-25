export const LOGIN_NAMESPACES = [
  "core.global",
  "core.auth.sign_in",
  "core.auth.sso",
  "core.auth.reset_password",
] as const;

export const REGISTER_NAMESPACES = [
  "core.global",
  "core.auth.sign_up",
  "core.auth.sso",
] as const;

/** What the SSO callback screens render strings from. */
export const SSO_CALLBACK_NAMESPACES = [
  "core.global",
  "core.auth.sso",
  "core.auth.reset_password",
  "core.auth.sign_in",
] as const;

/** Loaded only when a member has to replace an imported authenticator. */
export const MFA_ROTATION_NAMESPACES = [
  "core.global",
  "core.auth.mfa_rotation",
  "core.auth.settings.two_factor",
] as const;
