import { HTTPException } from "hono/http-exception";

import type { SsoAssertion } from "@/lib/shared/sso-assertion";

import { normalizeEmailAddress } from "@/lib/email-canonical";
import { normalizeSsoProfile } from "@/lib/sso-profile";

import type { SSOAdapter, SSOAssertionApiPlugin, SSOProviderUser } from "./sso";
import type { SsoProviderIdentity } from "./sso-connection";

const PROVIDER_TEXT_MAX_LENGTH = 255;

const boundedText = (value: unknown): null | string => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();

  return trimmed.length > 0 && trimmed.length <= PROVIDER_TEXT_MAX_LENGTH
    ? trimmed
    : null;
};

/** The visitor said no at the provider. Ends the attempt without an error. */
export class SSOCancelledError extends Error {
  constructor() {
    super("The visitor cancelled at the provider");
    this.name = "SSOCancelledError";
  }
}

/**
 * What came back from the provider: an authorization code for an
 * `SSOApiPlugin`, or a signed answer for an `SSOAssertionApiPlugin`.
 */
export type SSOCallbackResponse =
  | { assertion: SsoAssertion }
  | { code: string; params?: Readonly<Record<string, string>> };

/** The attempt's secrets, once core has found and consumed it. */
export interface SsoAttemptSecrets {
  codeVerifier: string;
  nonce: string;
  state: string;
}

const isAssertionAdapter = (
  adapter: SSOAdapter,
): adapter is SSOAssertionApiPlugin => "verifyAssertion" in adapter;

export const ssoIdentityOf = (
  adapter: Pick<SSOAdapter, "profileFields">,
  user: SSOProviderUser,
): SsoProviderIdentity => {
  const email = user.emailVerified ? boundedText(user.email) : null;

  return {
    email: email ? normalizeEmailAddress(email) : null,
    id: user.id,
    profile: normalizeSsoProfile(adapter, user),
    username: boundedText(user.username),
  };
};

const readProviderUser = async (
  adapter: SSOAdapter,
  response: SSOCallbackResponse,
  { codeVerifier, nonce, state }: SsoAttemptSecrets,
): Promise<SSOProviderUser> => {
  // The configured adapter decides which answer it takes, never the request.
  if (isAssertionAdapter(adapter)) {
    if ("assertion" in response) {
      return await adapter.verifyAssertion(response.assertion, { state });
    }
  } else if ("code" in response) {
    const context = { codeVerifier, nonce, params: response.params ?? {} };

    return await adapter.fetchUser(
      await adapter.fetchToken(response.code, context),
      context,
    );
  }

  throw new HTTPException(400, { message: "Invalid provider response" });
};

/**
 * Who the provider says this is, for signing in and for connecting an account
 * alike. Consume the attempt or the operation first: this talks to the provider.
 *
 * @throws Whatever the adapter throws, `HTTPException(400)` for an answer of the
 * other kind, `HTTPException(502)` for an account without a usable id.
 */
export const fetchSsoIdentity = async (
  adapter: SSOAdapter,
  response: SSOCallbackResponse,
  secrets: SsoAttemptSecrets,
): Promise<{ identity: SsoProviderIdentity; user: SSOProviderUser }> => {
  const user = await readProviderUser(adapter, response, secrets);
  const id = boundedText(user.id);
  if (!id) {
    throw new HTTPException(502, { message: "Invalid provider account" });
  }

  return { identity: ssoIdentityOf(adapter, { ...user, id }), user };
};
