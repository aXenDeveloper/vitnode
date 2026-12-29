import type { Context } from "hono";

import { and, eq } from "drizzle-orm";
import { getCookie } from "hono/cookie";
import { HTTPException } from "hono/http-exception";

import type { IntegrationProvider } from "@/integrations/provider";
import type { SsoAssertion } from "@/lib/shared/sso-assertion";
import type { SsoProfileField } from "@/lib/shared/sso-profile";
import type { EnvVitNode } from "@/middlewares/global.middleware";

import { core_users, core_users_sso } from "@/database/users";
import { userSsoLinkedEvent } from "@/events/users";
import { saveSignInAccess, signInScopes } from "@/integrations/member-access";
import {
  assertCanAuthenticate,
  assertProvenMemberCanAuthenticate,
  bindAuthProof,
  lockEligibleAccount,
} from "@/lib/account-holds/auth-state";
import { deleteAuthCookie, setAuthCookie } from "@/lib/auth-cookie";
import { CONFIG } from "@/lib/config";
import { isUniqueViolation } from "@/lib/db-errors";
import { canonicalizeEmail } from "@/lib/email-canonical";
import { assertNotBanned } from "@/lib/moderation/ban-list.server";
import { profileTextRefusal } from "@/lib/moderation/spam/profile";
import { ssoConnectedNotification } from "@/lib/notifications/core-types";
import { isPasswordSignInEnabled } from "@/lib/password-sign-in";
import { sendSecurityAlert } from "@/lib/security-alerts";
import { ensureServerSecret } from "@/lib/server-secret";
import { removeSpecialCharacters } from "@/lib/special-characters";
import { ssoConfirmsEmail } from "@/lib/sso-email-confirmation";
import {
  hashSsoSecret,
  pkceChallengeS256,
  randomSsoSecret,
  timingSafeEqualText,
} from "@/lib/sso-protocol";
import { findAccountOfMailbox } from "@/lib/user-email-lookup";

import type { SsoFlowStore } from "./sso-flow-store";
import type { SSOCallbackResponse } from "./sso-identity";

import { isEmailVerificationRequired } from "./email-verification";
import { PasswordModel } from "./password";
import { SsoConnectionModel, type SsoProviderIdentity } from "./sso-connection";
import { drizzleSsoFlowStore } from "./sso-flow-store";
import { fetchSsoIdentity, SSOCancelledError } from "./sso-identity";
import {
  createSsoLinkToken,
  SSO_LINK_SECRET_NAME,
  type SsoLinkOffer,
  verifySsoLinkToken,
} from "./sso-link-token";
import { UserModel } from "./user";
import {
  clearPasswordAttempts,
  reservePasswordAttempt,
  signInAttemptKey,
} from "./user/password-attempts";

/** The account an SSO provider returned, as an adapter's `fetchUser` maps it. */
export interface SSOProviderUser {
  /** Profile picture URL (HTTPS), for profile sync. `null` when the provider has none. */
  avatarUrl?: null | string;
  /**
   * The account's email, or `null` when the provider shares none. Only an
   * address core can trust (see `emailVerified`) is matched against existing
   * accounts or stored as verified; anything else sends a new visitor through
   * email confirmation instead.
   */
  email?: null | string;
  /**
   * Whether the provider confirmed the user owns `email`. Only `true` makes
   * core trust the address. Unset or `false` means core never trusts it: a
   * returning member still signs in by `id`, and a new one confirms an address
   * of their own by email link. Set `true` only when the provider vouches for
   * the address.
   */
  emailVerified?: boolean;
  firstName?: null | string;
  /** The provider's stable account id, stored to recognise the account next time. Up to 255 characters. */
  id: string;
  lastName?: null | string;
  /** Becomes the new user's name (special characters removed) on sign-up. A generic name is used when `null`. */
  username?: null | string;
}

/**
 * What a provider's token endpoint answered. Adapters may keep any extra
 * field they need later in `fetchUser` (an `id_token`, TikTok's `open_id`...).
 */
export interface SSOTokenResponse {
  [field: string]: unknown;
  access_token: string;
  /** The OpenID Connect ID token, when the provider issued one. */
  id_token?: string;
  token_type: string;
}

/** What core hands `getUrl` for one sign-in attempt. */
export interface SSOAuthorizationRequest {
  /** The PKCE `S256` challenge of {@link SSOCallbackContext.codeVerifier}. Send it when the provider supports PKCE. */
  codeChallenge: string;
  codeChallengeMethod: "S256";
  /** A fresh OpenID Connect nonce. Send it when the provider echoes it in the ID token. */
  nonce: string;
  /**
   * Scopes to request on top of the sign-in ones: what installed plugins need.
   * Only ever set for an adapter with an `integration`.
   */
  scopes?: readonly string[];
  /** Pass through unchanged. */
  state: string;
}

/**
 * The attempt's secrets, given back to `fetchToken` and `fetchUser`. They are
 * stored server-side between the two legs and never reach the browser.
 */
export interface SSOCallbackContext {
  /** The PKCE verifier matching the challenge `getUrl` received. */
  codeVerifier: string;
  /** The nonce `getUrl` received; check it against the ID token's `nonce`. */
  nonce: string;
  /**
   * Extra parameters the provider sent to the callback besides `code` and
   * `state` - Apple's `user` field on a first authorization, for instance.
   * Untrusted input: validate before use.
   */
  params: Readonly<Record<string, string>>;
}

/** What every adapter says about its provider, whichever way it answers. */
interface SSOAdapterBase {
  /** The sign-in button's background color, e.g. `"#5865f2"`; the text color is picked for contrast. */
  brandColor?: string;
  /** The provider's authorization URL. Must pass `state` through unchanged and use {@link getRedirectUri} as the redirect URI. */
  getUrl: (request: SSOAuthorizationRequest) => string;
  /** The button's icon, as SVG markup. */
  icon?: string;
  /** Unique provider id, used in URLs (`login/sso/{id}`) and to store linked accounts. Letters, digits, `_` and `-`. */
  id: string;
  /** The provider's display name, e.g. `"Google"`. */
  name: string;
  /** Which profile fields the adapter supplies, so users can sync them from this provider. Defaults to none. */
  profileFields?: readonly SsoProfileField[];
}

/**
 * An SSO (OAuth / OpenID Connect) provider adapter, listed in the API config's
 * `authorization.ssoAdapters`. Core's built-in adapters live in
 * `@vitnode/api/adapters/sso/*`; a custom provider implements this shape.
 *
 * Sign-in flow: `getUrl` sends the browser to the provider with a state,
 * PKCE challenge and nonce that core stores server-side, single use, for ten
 * minutes, bound to the browser and the provider. The provider redirects to
 * {@link getRedirectUri}; core consumes the attempt, then calls `fetchToken`
 * and `fetchUser`. A known identity signs in by its `id`, whatever the email
 * says. An unknown one with a trusted email signs up, or - when that email
 * belongs to an account - links after that account's password. An unknown one
 * without a trusted email confirms an address through an emailed link first.
 *
 * For a provider that answers with signed parameters instead of a code, see
 * {@link SSOAssertionApiPlugin}.
 *
 * Server-only.
 */
export interface SSOApiPlugin extends SSOAdapterBase {
  /**
   * Optional access to provider APIs for plugins. With it, `getUrl` has to
   * request {@link SSOAuthorizationRequest.scopes} and `fetchToken` has to keep
   * the provider's `scope`, `expires_in` and `refresh_token`, so signing in also
   * updates the member's plugin permissions.
   */
  integration?: IntegrationProvider;
  /** Exchanges the authorization code for tokens. Throw an `HTTPException` to fail the sign-in. */
  fetchToken: (
    code: string,
    context: SSOCallbackContext,
  ) => Promise<SSOTokenResponse>;
  /**
   * Reads the provider account with the tokens. Validate an ID token here when
   * the provider issues one. Set `emailVerified: true` only for an address
   * the provider confirmed - anything else is treated as unconfirmed.
   */
  fetchUser: (
    token: SSOTokenResponse,
    context: SSOCallbackContext,
  ) => Promise<SSOProviderUser>;
}

/** What core knows about the attempt an assertion answers. */
export interface SSOAssertionContext {
  /** The state `getUrl` received, from an attempt that was live and is used up now. */
  state: string;
}

/**
 * The adapter of a provider that answers with signed parameters in the browser's
 * address, as OpenID 2.0 does, instead of a code to exchange. There are no
 * tokens. List it in `authorization.ssoAdapters` beside any {@link SSOApiPlugin}.
 *
 * `getUrl` has to put `state` into the return address the provider signs. Core
 * keeps the attempt as for every provider and consumes it - once, for this
 * browser or this member - before it calls `verifyAssertion`.
 *
 * Server-only.
 */
export interface SSOAssertionApiPlugin extends SSOAdapterBase {
  /**
   * Checks the answer with the provider and returns whose it is. The parameters
   * come from the browser, so check that the signed return address carries
   * `context.state`, that every value you use is signed, and never call an
   * address found in them.
   *
   * @throws {SSOCancelledError} When the visitor turned the request down.
   * @throws An `HTTPException` to fail the sign-in: `400` for an answer that
   * does not hold, `502` for a provider that cannot be asked.
   */
  verifyAssertion: (
    assertion: SsoAssertion,
    context: SSOAssertionContext,
  ) => Promise<SSOProviderUser>;
}

/** Any adapter `authorization.ssoAdapters` takes. */
export type SSOAdapter = SSOApiPlugin | SSOAssertionApiPlugin;

export { SSOCancelledError } from "./sso-identity";

export type SSOCallbackOutcome =
  | { email: null | string; kind: "email_required" }
  | {
      email: string;
      hasPassword: boolean;
      kind: "link_required";
      linkToken: string;
    }
  | { kind: "cancelled" }
  | { kind: "email_unavailable" }
  | { kind: "signed_in"; userId: number };

/**
 * The OAuth redirect URI for provider `code`: `login/sso/{code}` under
 * `VITNODE_WEB_URL`, a path in it included. Register it with the provider, and
 * send the same value from `getUrl` and `fetchToken`.
 */
export const getRedirectUri = (code: string) =>
  new URL(
    `${CONFIG.web.href.replace(/\/?$/, "/")}login/sso/${code}`,
  ).toString();

/** How long a sign-in round trip may take, provider screens included. */
export const SSO_ATTEMPT_TTL_MS = 10 * 60_000;

/** How long an identity may wait for its email to be confirmed. */
export const SSO_PENDING_TTL_MS = 30 * 60_000;

const NAME_MAX_LENGTH = 32;

const COOKIE_SECRET = /^[\w-]{43,128}$/;

export class SSOModel {
  constructor(c: Context<EnvVitNode>) {
    this.c = c;
    this.plugins = c.get("core").authorization.ssoAdapters;
  }

  private readonly c: Context<EnvVitNode>;
  private readonly plugins: SSOAdapter[];

  /**
   * Stops before anything is written, offered or said about an account that is
   * on hold, or was at any time since this visitor set off for the provider.
   *
   * `isConnected` when the provider account already belongs to the member. A
   * matching email address alone proves less, so it never names the hold.
   *
   * @returns the account's auth revision, for a token minted from here on.
   * @throws {AccountOnHoldError} With `isConnected`, while the account is on hold.
   * @throws {AccountHeldError} A `403` with no body.
   */
  private async assertOwnerMaySignIn(
    userId: number,
    startedAt: Date,
    { isConnected = false }: { isConnected?: boolean } = {},
  ): Promise<number> {
    bindAuthProof(this.c, userId, { issuedAt: startedAt });

    return isConnected
      ? await assertProvenMemberCanAuthenticate(this.c, userId)
      : await assertCanAuthenticate(this.c, userId);
  }

  private cookieName(suffix: "binding" | "pending"): string {
    return `${this.c.get("core").authorization.cookieName}--sso-${suffix}`;
  }

  private async linkSecret(): Promise<string> {
    return await ensureServerSecret(this.c.get("db"), SSO_LINK_SECRET_NAME);
  }

  private async mintLinkToken(offer: SsoLinkOffer): Promise<string> {
    return createSsoLinkToken({ offer, secret: await this.linkSecret() }).token;
  }

  private provider(providerId: string): SSOAdapter {
    const provider = this.plugins.find(p => p.id === providerId);
    if (!provider) throw new HTTPException(404);

    return provider;
  }

  private readCookieSecret(suffix: "binding" | "pending"): null | string {
    const value = getCookie(this.c, this.cookieName(suffix));

    return value && COOKIE_SECRET.test(value) ? value : null;
  }

  /**
   * Signs up a new member for a provider identity, linked to it. The name is
   * the provider's username, or "{Provider} user" when it is too short or a
   * word filter for profiles refuses it, with a short suffix when another
   * member already holds it.
   *
   * The account and its link commit together. When another request claimed the
   * provider account or the address first, nothing is left behind and the
   * visitor continues as whoever owns the provider account by now.
   *
   * @throws `HTTPException(409)` when only the address was taken.
   */
  private async signUpLinked({
    email,
    identity,
    provider,
    startedAt,
  }: {
    email: string;
    identity: SsoProviderIdentity;
    provider: SSOAdapter;
    startedAt: Date;
  }): Promise<number> {
    const base = removeSpecialCharacters(
      identity.username ?? `${provider.name} user`,
      false,
    )
      .slice(0, NAME_MAX_LENGTH)
      .trim();
    const isUsable =
      base.length >= 3 &&
      !(
        identity.username &&
        (await profileTextRefusal(this.c, { name: base }, { userId: null }))
      );
    const fallback = isUsable ? base : `${provider.name} user`;

    for (let attempt = 0; ; attempt++) {
      const name =
        attempt === 0
          ? fallback
          : `${fallback.slice(0, NAME_MAX_LENGTH - 5).trim()} ${randomDigits(4)}`;

      try {
        return await this.createAccount({
          email,
          inTransaction: async (tx, user) => {
            await tx.insert(core_users_sso).values({
              providerAccountId: identity.id,
              providerEmail: identity.email,
              providerId: provider.id,
              providerUsername: identity.username,
              userId: user.id,
            });
          },
          name,
        });
      } catch (error) {
        const taken =
          error instanceof HTTPException && error.status === 409
            ? error.message
            : null;
        const raced = isUniqueViolation(error);
        if (taken === null && !raced) throw error;

        // Sign-ups wait for each other, so a second round trip of the same
        // visitor finds the address taken by their own new account.
        const owner = await this.findLinkedUser(provider.id, identity.id);
        if (owner) {
          await this.assertOwnerMaySignIn(owner.userId, startedAt, {
            isConnected: true,
          });

          return owner.userId;
        }
        // The next attempt picks another name. The address stays taken.
        const mayRetry = raced || taken === "Name already exists";
        if (!mayRetry || attempt >= 3) throw error;
      }
    }
  }

  private async verifyIdentity({
    providerId,
    state,
    ...response
  }: SSOCallbackResponse & {
    providerId: string;
    state: string;
  }): Promise<{
    identity: SsoProviderIdentity;
    provider: SSOAdapter;
    startedAt: Date;
    token: SSOTokenResponse | undefined;
    trustedEmail: null | string;
    untrustedEmail: null | string;
  }> {
    const attempt = await this.consumeAttempt({ providerId, state });
    const provider = this.provider(providerId);
    const { identity, token, user } = await fetchSsoIdentity(
      provider,
      response,
      {
        codeVerifier: attempt.codeVerifier,
        nonce: attempt.nonce,
        state,
      },
    );

    return {
      identity,
      provider,
      startedAt: attempt.createdAt,
      token,
      trustedEmail: identity.email,
      untrustedEmail: identity.email ?? user.email?.slice(0, 255) ?? null,
    };
  }

  /**
   * Finishes a provider round trip: sign in, sign up, ask to link, or ask for
   * an email. `cancelled` when the visitor turned it down there. Throws `400`
   * for a state that is unknown, expired, already used, from another browser or
   * for another provider.
   */
  async callback(
    request: SSOCallbackResponse & { providerId: string; state: string },
  ): Promise<SSOCallbackOutcome> {
    const { providerId } = request;
    let verified: Awaited<ReturnType<SSOModel["verifyIdentity"]>>;
    try {
      verified = await this.verifyIdentity(request);
    } catch (error) {
      if (error instanceof SSOCancelledError) return { kind: "cancelled" };
      throw error;
    }
    const {
      identity,
      provider,
      startedAt,
      token: providerToken,
      trustedEmail,
      untrustedEmail,
    } = verified;
    const saveAccess = async (userId: number) => {
      await saveSignInAccess(this.c, {
        accountId: identity.id,
        provider: providerId,
        token: providerToken,
        userId,
      });
    };

    const linked = await this.findLinkedUser(providerId, identity.id);
    if (linked) {
      await this.assertOwnerMaySignIn(linked.userId, startedAt, {
        isConnected: true,
      });

      if (
        trustedEmail &&
        ssoConfirmsEmail({
          accountEmail: linked.email,
          emailVerified: linked.emailVerified,
          providerEmail: trustedEmail,
        })
      ) {
        await this.c.get("db").transaction(async tx => {
          await lockEligibleAccount(this.c, tx, linked.userId);
          await tx
            .update(core_users)
            .set({ emailVerified: true })
            .where(eq(core_users.id, linked.userId));
        });
      }

      await new SsoConnectionModel(this.c).afterSignIn({
        identity,
        providerId,
        userId: linked.userId,
      });
      await saveAccess(linked.userId);

      return { kind: "signed_in", userId: linked.userId };
    }

    if (trustedEmail) {
      const outcome = await this.signUpOrOfferLink({
        email: trustedEmail,
        identity,
        provider,
        startedAt,
      });
      if (outcome.kind === "signed_in") await saveAccess(outcome.userId);

      return outcome;
    }

    if (!isEmailVerificationRequired(this.c)) {
      return { kind: "email_unavailable" };
    }

    const token = randomSsoSecret();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + SSO_PENDING_TTL_MS);
    await this.flowStore.savePending(
      {
        createdAt: startedAt,
        expiresAt,
        profile: identity.profile,
        providerAccountId: identity.id,
        providerId,
        providerUsername: identity.username,
        tokenHash: hashSsoSecret(token),
      },
      now,
    );
    setAuthCookie(this.c, this.cookieName("pending"), token, {
      expires: expiresAt,
    });

    return { email: untrustedEmail, kind: "email_required" };
  }

  clearPendingCookie(): void {
    deleteAuthCookie(this.c, this.cookieName("pending"));
  }

  /**
   * Consumes the attempt `state` names - once - and checks it belongs to this
   * browser and this provider and has not expired.
   *
   * @throws `HTTPException(400)` otherwise.
   */
  async consumeAttempt({
    providerId,
    state,
  }: {
    providerId: string;
    state: string;
  }): Promise<{ codeVerifier: string; createdAt: Date; nonce: string }> {
    const invalid = () => new HTTPException(400, { message: "Invalid state" });
    const binding = this.readCookieSecret("binding");
    if (!binding || state.length > 256) throw invalid();

    const attempt = await this.flowStore.consumeAttempt(hashSsoSecret(state));
    if (
      !attempt ||
      attempt.expiresAt.getTime() <= Date.now() ||
      attempt.providerId !== providerId ||
      !timingSafeEqualText(attempt.bindingHash, hashSsoSecret(binding))
    ) {
      throw invalid();
    }

    return {
      codeVerifier: attempt.codeVerifier,
      createdAt: attempt.createdAt,
      nonce: attempt.nonce,
    };
  }

  /**
   * Creates a member whose email is already proven - by the provider, or by
   * the emailed link. `409` when the name or the address is taken, `403`
   * when the address, its domain or the client IP is banned.
   * `inTransaction` runs in the account's own transaction; a throw there leaves
   * no account behind.
   */
  async createAccount({
    email,
    inTransaction,
    name,
  }: Pick<Parameters<UserModel["signUp"]>[0], "inTransaction"> & {
    email: string;
    name: string;
  }): Promise<number> {
    await assertNotBanned(this.c, { email, stage: "sign_up" });
    const user = await new UserModel().signUp(
      {
        email,
        emailVerified: true,
        hashedPassword: undefined,
        inTransaction,
        name,
        newsletter: false,
      },
      this.c,
    );

    return user.id;
  }

  /** The member already linked to this provider account, if any. */
  async findLinkedUser(
    providerId: string,
    providerAccountId: string,
  ): Promise<null | { email: string; emailVerified: boolean; userId: number }> {
    const [row] = await this.c
      .get("db")
      .select({
        email: core_users.email,
        emailVerified: core_users.emailVerified,
        userId: core_users_sso.userId,
      })
      .from(core_users_sso)
      .innerJoin(core_users, eq(core_users.id, core_users_sso.userId))
      .where(
        and(
          eq(core_users_sso.providerId, providerId),
          eq(core_users_sso.providerAccountId, providerAccountId),
        ),
      )
      .limit(1);

    return row ?? null;
  }

  /**
   * Starts a sign-in: stores a single-use attempt (state, PKCE verifier,
   * nonce) bound to this browser through an HttpOnly cookie, and returns the
   * provider URL.
   */
  async getUrl(providerId: string) {
    const provider = this.provider(providerId);
    const binding = this.readCookieSecret("binding") ?? randomSsoSecret();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + SSO_ATTEMPT_TTL_MS);
    const state = randomSsoSecret();
    const codeVerifier = randomSsoSecret(48);
    const nonce = randomSsoSecret();
    const scopes = signInScopes(this.c, providerId);

    await this.flowStore.saveAttempt(
      {
        bindingHash: hashSsoSecret(binding),
        codeVerifier,
        createdAt: now,
        expiresAt,
        nonce,
        providerId,
        stateHash: hashSsoSecret(state),
      },
      now,
    );
    setAuthCookie(this.c, this.cookieName("binding"), binding, {
      expires: expiresAt,
    });

    return provider.getUrl({
      codeChallenge: pkceChallengeS256(codeVerifier),
      codeChallengeMethod: "S256",
      nonce,
      ...(scopes.length > 0 ? { scopes } : {}),
      state,
    });
  }

  async link({
    password,
    providerId,
    token,
  }: {
    password: string;
    providerId: string;
    token: string;
  }): Promise<{ userId: number }> {
    if (!this.plugins.some(p => p.id === providerId)) {
      throw new HTTPException(404);
    }

    const offer = verifySsoLinkToken({
      providerId,
      secret: await this.linkSecret(),
      token,
    });
    if (!offer) {
      throw new HTTPException(400, { message: "Invalid link token" });
    }

    bindAuthProof(this.c, offer.userId, {
      revision: offer.authRevision ?? 0,
    });
    const attemptKey = await signInAttemptKey(this.c, offer);
    await reservePasswordAttempt(this.c.get("db"), attemptKey);
    const [user] = await this.c
      .get("db")
      .select({
        id: core_users.id,
        email: core_users.email,
        emailVerified: core_users.emailVerified,
        password: core_users.password,
      })
      .from(core_users)
      .where(eq(core_users.id, offer.userId))
      .limit(1);
    const passwords = new PasswordModel();

    if (
      !user?.password ||
      canonicalizeEmail(user.email) !== canonicalizeEmail(offer.email)
    ) {
      await passwords.verifyDummyPassword(password);

      throw new HTTPException(403);
    }

    const validPassword = await passwords.verifyPassword(
      password,
      user.password,
    );
    // Looked up for a wrong password too, so its answer takes as long and says
    // as little whether or not there is a hold.
    if (!validPassword) {
      await assertCanAuthenticate(this.c, user.id);
      throw new HTTPException(403);
    }
    await assertProvenMemberCanAuthenticate(this.c, user.id);

    await clearPasswordAttempts(this.c.get("db"), attemptKey);
    await this.c
      .get("db")
      .transaction(async tx => {
        await lockEligibleAccount(this.c, tx, user.id);
        const [current] = await tx
          .select({ password: core_users.password, email: core_users.email })
          .from(core_users)
          .where(eq(core_users.id, user.id))
          .for("update");
        if (current?.password !== user.password || current.email !== user.email)
          throw new HTTPException(403);
        const [existing] = await tx
          .select({ userId: core_users_sso.userId })
          .from(core_users_sso)
          .where(
            and(
              eq(core_users_sso.providerId, providerId),
              eq(core_users_sso.providerAccountId, offer.providerAccountId),
            ),
          )
          .limit(1);

        if (existing && existing.userId !== user.id) {
          throw new HTTPException(409, {
            message: "Provider account already linked",
          });
        }

        if (!existing) {
          const [otherAccount] = await tx
            .select({ userId: core_users_sso.userId })
            .from(core_users_sso)
            .where(
              and(
                eq(core_users_sso.userId, user.id),
                eq(core_users_sso.providerId, providerId),
              ),
            )
            .limit(1);

          if (otherAccount) {
            throw new HTTPException(409, {
              message: "Another account from this provider is already linked",
            });
          }

          await tx.insert(core_users_sso).values({
            userId: user.id,
            providerId,
            providerAccountId: offer.providerAccountId,
            providerEmail: offer.providerEmail ?? null,
          });
        }

        if (
          ssoConfirmsEmail({
            accountEmail: user.email,
            emailVerified: user.emailVerified,
            providerEmail: offer.email,
          })
        ) {
          await tx
            .update(core_users)
            .set({ emailVerified: true })
            .where(eq(core_users.id, user.id));
        }
      })
      .catch((error: unknown) => {
        if (isUniqueViolation(error)) {
          throw new HTTPException(409, {
            message: "Provider account already linked",
          });
        }

        throw error;
      });

    await sendSecurityAlert(this.c, async notifications =>
      notifications.publish({
        actorId: null,
        data: {
          provider:
            this.c
              .get("core")
              .authorization.ssoAdapters.find(one => one.id === providerId)
              ?.name ?? providerId,
        },
        idempotencyKey: `sso-connected:${user.id}:${providerId}:${Date.now()}`,
        recipients: [user.id],
        type: ssoConnectedNotification,
      }),
    );
    await this.c.get("events").emit(userSsoLinkedEvent, {
      email: user.email,
      providerId,
      userId: user.id,
    });

    return { userId: user.id };
  }

  /** Keeps this browser's pending-sign-in cookie alive until `expiresAt`. */
  refreshPendingCookie(expiresAt: Date): void {
    const token = this.pendingToken;
    if (token) {
      setAuthCookie(this.c, this.cookieName("pending"), token, {
        expires: expiresAt,
      });
    }
  }

  /**
   * The new identity's next step once core holds an email it trusts - from
   * the provider, or confirmed by email link: a fresh account, or the existing
   * account's password before linking.
   *
   * @throws {AccountHeldError} A `403` with no body when the address belongs to
   * an account on hold: no offer, no second account.
   */
  async signUpOrOfferLink({
    email,
    identity,
    provider,
    providerEmail = email,
    startedAt,
  }: {
    email: string;
    identity: SsoProviderIdentity;
    provider: SSOAdapter;
    /** The address to record as the provider's own; `null` when the provider shared none. */
    providerEmail?: null | string;
    /** When the provider round trip began, to refuse one older than a hold. */
    startedAt: Date;
  }): Promise<
    Extract<SSOCallbackOutcome, { kind: "link_required" | "signed_in" }>
  > {
    const existing = await findAccountOfMailbox(this.c.get("db"), email);

    if (!existing) {
      const userId = await this.signUpLinked({
        email,
        identity: { ...identity, email: providerEmail },
        provider,
        startedAt,
      });

      return { kind: "signed_in", userId };
    }

    const authRevision = await this.assertOwnerMaySignIn(
      existing.id,
      startedAt,
    );
    const [credentials] = await this.c
      .get("db")
      .select({ password: core_users.password })
      .from(core_users)
      .where(eq(core_users.id, existing.id))
      .limit(1);

    return {
      email: existing.email,
      hasPassword: isPasswordSignInEnabled(this.c) && !!credentials?.password,
      kind: "link_required",
      linkToken: await this.mintLinkToken({
        authRevision,
        email,
        providerAccountId: identity.id,
        providerEmail,
        providerId: provider.id,
        userId: existing.id,
      }),
    };
  }

  get flowStore(): SsoFlowStore {
    return drizzleSsoFlowStore(this.c.get("db"));
  }

  /** The pending identity this browser's cookie names, if it is still live. */
  get pendingToken(): null | string {
    return this.readCookieSecret("pending");
  }
}

const randomDigits = (length: number): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(length)), byte =>
    (byte % 10).toString(),
  ).join("");
