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
