/** Server-only credentials. Core stores these encrypted and never returns them to a plugin. */
export interface IntegrationToken {
  accessToken: string;
  /** Absolute expiry in Unix milliseconds. */
  expiresAt: number;
  /** Stable ID read from the provider using this access token, never the email address. */
  providerAccountId: string;
  /** A refresh may omit the token when the previous one remains valid. */
  refreshToken?: string;
  /** Scopes actually granted by the provider, which may differ from those requested. */
  scopes: string[];
}

/** A revoked or expired authorization requires reconnecting. Network errors do not. */
export class IntegrationAuthorizationError extends Error {
  constructor() {
    super("Integration authorization expired");
    this.name = "IntegrationAuthorizationError";
  }
}

/** Operation names and the data a plugin can send and receive. */
export interface IntegrationOperations {
  freeBusy: {
    /** RFC 3339 interval in the connected Google account's primary calendar. */
    input: { timeMax: string; timeMin: string };
    output: { end: string; start: string }[];
  };
  getGuildMember: {
    input: { guildId: string };
    output: { roles: string[] };
  };
  listGuilds: {
    input: Record<string, never>;
    output: { id: string; name: string }[];
  };
}

/** A fixed provider operation. Never forward a plugin-supplied URL or headers. */
export interface IntegrationOperation {
  /** Validate the input before calling the provider and return only the contracted fields. */
  execute: (accessToken: string, input: unknown) => Promise<unknown>;
  /** All of these scopes must be covered by the grant and the plugin's permission. */
  scopes: readonly string[];
}

/** Server-only authorization for delegated API access, separate from SSO sign-in. */
export interface IntegrationProvider {
  /** Bind the one-time state and PKCE challenge, adding only scopes needed to identify the account. */
  authorize: (request: {
    codeChallenge: string;
    redirectUri: string;
    scopes: readonly string[];
    state: string;
  }) => string;
  /** Exchange the code using the original redirect URI and verifier. */
  exchange: (request: {
    code: string;
    codeVerifier: string;
    redirectUri: string;
  }) => Promise<IntegrationToken>;
  /** Only operations registered here can run. */
  operations: Readonly<Record<string, IntegrationOperation>>;
  /** Resolve the account and actual scopes again after each rotation. */
  refresh: (refreshToken: string) => Promise<IntegrationToken>;
  /** May revoke all grants for this account and OAuth client. */
  revoke: (token: string) => Promise<void>;
}
