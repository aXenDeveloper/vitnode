/**
 * The site-wide two-factor sign-in policy, the API config's
 * `authorization.twoFactor`. Members can always turn it on themselves, and a
 * single role can require it in the AdminCP.
 */
export interface TwoFactorConfig {
  /**
   * A passkey counts as both factors: signing in with one asks for no code,
   * and it can answer "Confirm it's you". Turn off to ask for an authenticator
   * code after a passkey too. Defaults to `true`.
   */
  passkeysCount?: boolean;
  /**
   * Everyone must use two-factor sign-in to open the AdminCP. An admin without
   * it gets a setup screen first, so nobody is locked out. Defaults to `false`;
   * the AdminCP Debug panel warns while it is off.
   */
  requireForAdmins?: boolean;
}

export type ResolvedTwoFactorConfig = Required<TwoFactorConfig>;

/** {@link TwoFactorConfig} with its defaults applied. */
export const resolveTwoFactorConfig = (
  config: TwoFactorConfig | undefined,
): ResolvedTwoFactorConfig => ({
  passkeysCount: config?.passkeysCount ?? true,
  requireForAdmins: config?.requireForAdmins ?? false,
});
