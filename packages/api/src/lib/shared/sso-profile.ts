export const SSO_PROFILE_FIELDS = ["avatar", "firstName", "lastName"] as const;

export type SsoProfileField = (typeof SSO_PROFILE_FIELDS)[number];

export const SSO_CONNECTION_INTENTS = ["link", "import", "sync"] as const;

export type SsoConnectionIntent = (typeof SSO_CONNECTION_INTENTS)[number];

export const SSO_OPERATION_INTENTS = [
  ...SSO_CONNECTION_INTENTS,
  "preview",
] as const;

export type SsoOperationIntent = (typeof SSO_OPERATION_INTENTS)[number];

export const SSO_CONNECTION_STATE_PREFIX: Record<SsoConnectionIntent, string> =
  {
    import: "ci_",
    link: "cl_",
    sync: "cs_",
  };

/** What follows the prefix: 32 random bytes as lowercase hex. */
const SSO_CONNECTION_STATE_SECRET = /^[0-9a-f]{64}$/;

/**
 * Which connected-account operation a provider round trip was started for, read
 * from the whole `state`: a prefix from {@link SSO_CONNECTION_STATE_PREFIX} and
 * exactly 64 lowercase hex characters.
 *
 * The prefix alone says nothing. A sign-in state is 43 random Base64URL
 * characters, so it can start with any of the three.
 *
 * Only picks the path. The API still checks the single-use attempt, its expiry,
 * provider, member and intent.
 *
 * @returns `null` for every other value, a sign-in state included.
 */
export const ssoConnectionIntentOfState = (
  state: string | undefined,
): null | SsoConnectionIntent => {
  if (!state) return null;

  return (
    SSO_CONNECTION_INTENTS.find(intent => {
      const prefix = SSO_CONNECTION_STATE_PREFIX[intent];

      return (
        state.startsWith(prefix) &&
        SSO_CONNECTION_STATE_SECRET.test(state.slice(prefix.length))
      );
    }) ?? null
  );
};
