import type { Context } from "hono";

import { HTTPException } from "hono/http-exception";
import { createTranslator } from "use-intl";

import type { EnvVitNode } from "@/middlewares/global.middleware";

import { core_users } from "@/database/users";
import {
  assertCanAuthenticate,
  bindAuthProof,
  isAccountHeld,
} from "@/lib/account-holds/auth-state";
import { CONFIG } from "@/lib/config";
import {
  canonicalizeEmail,
  normalizeEmailAddress,
} from "@/lib/email-canonical";
import { hashSsoSecret, randomSsoSecret } from "@/lib/sso-protocol";
import { matchesEmail, pickAccountForEmail } from "@/lib/user-email-lookup";

import type { SSOCallbackOutcome } from "./sso";
import type { SsoPendingRecord } from "./sso-flow-store";

import { SSOModel } from "./sso";
import { SsoConnectionModel } from "./sso-connection";
import { takeAttempt } from "./user/password-attempts";

/** How long a confirmation link works. The pending sign-in lives as long. */
export const SSO_EMAIL_LINK_TTL_MS = 30 * 60_000;
export const SSO_EMAIL_LINK_MAX_SENDS = 5;
export const SSO_EMAIL_LINK_COOLDOWN_MS = 30_000;
/**
 * The pause between links to one mailbox, across every pending sign-in, once
 * {@link SSO_EMAIL_LINK_MAX_SENDS} went there within a day.
 */
const SSO_EMAIL_LINK_MAILBOX_PAUSE_MS = 30 * 60_000;

export type SsoEmailCompletionError =
  | "invalid_link"
  | "invalid_pending"
  | "too_many_emails";

const failure = (status: 400 | 429, error: SsoEmailCompletionError) =>
  new HTTPException(status, { message: error });

/**
 * The last step for a provider identity that brought no trustworthy email:
 * the visitor names an address, opens the link emailed to it in the same
 * browser, and only then is an account created - or the existing account's
 * password asked for before linking. Server-only.
 */
export class SsoEmailCompletionModel {
  constructor(c: Context<EnvVitNode>) {
    this.c = c;
    this.sso = new SSOModel(c);
  }

  private readonly c: Context<EnvVitNode>;
  private readonly sso: SSOModel;

  /** Whether the link could only lead to an account that may not sign in. */
  private async isHeldIdentity({
    address,
    pending,
  }: {
    address: string;
    pending: SsoPendingRecord;
  }): Promise<boolean> {
    const db = this.c.get("db");
    const [linked, candidates] = await Promise.all([
      this.sso.findLinkedUser(pending.providerId, pending.providerAccountId),
      db
        .select({ email: core_users.email, id: core_users.id })
        .from(core_users)
        .where(matchesEmail(address))
        .limit(2),
    ]);
    // The linked member signs in whatever address was typed.
    const ownerId =
      linked?.userId ?? pickAccountForEmail(candidates, address)?.id ?? 0;

    return await isAccountHeld(db, ownerId, pending.createdAt);
  }

  /**
   * Counts a link to `address` across every pending sign-in, because each new
   * provider round trip starts with a fresh one. Aliases of a mailbox share the
   * count. `false` when it had enough of them for now.
   */
  private async mayMail(address: string, now: Date): Promise<boolean> {
    return await takeAttempt(
      this.c.get("db"),
      `sso-email:${canonicalizeEmail(address)}`,
      {
        now: now.getTime(),
        pauseMs: count =>
          count < SSO_EMAIL_LINK_MAX_SENDS
            ? SSO_EMAIL_LINK_COOLDOWN_MS
            : SSO_EMAIL_LINK_MAILBOX_PAUSE_MS,
        windowMs: 24 * 60 * 60_000,
      },
    );
  }

  private pendingTokenHash(): string {
    const token = this.sso.pendingToken;
    if (!token) throw failure(400, "invalid_pending");

    return hashSsoSecret(token);
  }

  /**
   * Checks the link from the email against this browser's pending identity
   * and consumes it once: signs in the member it is linked to by now, signs
   * up a new member with the confirmed address, or returns the link offer for
   * the account that already owns it.
   *
   * @throws {AccountHeldError} A `403` with no body when the provider account or
   * the address belongs to an account on hold.
   * @throws `HTTPException(400)` with `invalid_pending` when this browser has
   * no pending sign-in (another browser, or expired), and `invalid_link` for
   * an expired, replaced or already used link.
   */
  async confirm({
    providerId,
    token,
  }: {
    providerId: string;
    token: string;
  }): Promise<
    Extract<SSOCallbackOutcome, { kind: "link_required" | "signed_in" }>
  > {
    const tokenHash = this.pendingTokenHash();
    const now = new Date();
    const pending = await this.sso.flowStore.consumeConfirmed({
      confirmHash: hashSsoSecret(token),
      now,
      tokenHash,
    });
    if (!pending) {
      const waiting = await this.sso.flowStore.findPending({ now, tokenHash });
      throw failure(400, waiting ? "invalid_link" : "invalid_pending");
    }

    this.sso.clearPendingCookie();
    const provider = this.c
      .get("core")
      .authorization.ssoAdapters.find(one => one.id === providerId);
    if (!(provider && pending.providerId === providerId && pending.email)) {
      throw failure(400, "invalid_pending");
    }

    const identity = {
      email: null,
      id: pending.providerAccountId,
      profile: pending.profile ?? {
        avatarUrl: null,
        firstName: null,
        lastName: null,
      },
      username: pending.providerUsername,
    };

    const linked = await this.sso.findLinkedUser(providerId, identity.id);
    if (linked) {
      bindAuthProof(this.c, linked.userId, { issuedAt: pending.createdAt });
      await assertCanAuthenticate(this.c, linked.userId);
      await new SsoConnectionModel(this.c).afterSignIn({
        identity,
        providerId,
        userId: linked.userId,
      });

      return { kind: "signed_in", userId: linked.userId };
    }

    return await this.sso.signUpOrOfferLink({
      email: pending.email,
      identity,
      provider,
      providerEmail: null,
      startedAt: pending.createdAt,
    });
  }

  /**
   * Emails a fresh confirmation link to `email` for this browser's pending
   * identity, replacing any earlier link. Says nothing about whether the
   * address has an account. Nothing is sent when the address or the provider
   * account belongs to an account on hold; the answer, the send limit and the
   * cooldown stay the same.
   *
   * @throws `HTTPException(400)` without a live pending identity for
   * `providerId`, `429` past five emails or within 30 seconds of the last one,
   * counted for this browser's sign-in and for the mailbox. A refusal keeps the
   * last link valid.
   */
  async sendLink({
    email,
    providerId,
  }: {
    email: string;
    providerId: string;
  }): Promise<void> {
    const provider = this.c
      .get("core")
      .authorization.ssoAdapters.find(one => one.id === providerId);
    const tokenHash = this.pendingTokenHash();
    const now = new Date();
    const pending = await this.sso.flowStore.findPending({ now, tokenHash });
    if (!(pending && provider && pending.providerId === providerId)) {
      throw failure(400, "invalid_pending");
    }

    const address = normalizeEmailAddress(email);
    // Before the new link replaces the last one, and the same for every address.
    if (!(await this.mayMail(address, now))) {
      throw failure(429, "too_many_emails");
    }

    const token = randomSsoSecret();
    const expiresAt = new Date(now.getTime() + SSO_EMAIL_LINK_TTL_MS);
    const stored = await this.sso.flowStore.setPendingConfirmation({
      confirmHash: hashSsoSecret(token),
      cooldownMs: SSO_EMAIL_LINK_COOLDOWN_MS,
      email: address,
      expiresAt,
      maxSends: SSO_EMAIL_LINK_MAX_SENDS,
      now,
      tokenHash,
    });
    if (!stored) throw failure(429, "too_many_emails");

    this.sso.refreshPendingCookie(expiresAt);
    const confirmUrl = new URL(
      `login/sso/${providerId}?confirm=${encodeURIComponent(token)}`,
      CONFIG.web.href,
    );

    if (await this.isHeldIdentity({ address, pending })) return;

    const { default: SsoConfirmEmailTemplate } =
      await import("@/emails/sso-confirm-email");
    await this.c.get("email").send({
      sensitive: true,
      content: props =>
        SsoConfirmEmailTemplate({
          ...props,
          confirmUrl: confirmUrl.href,
          expiryDate: expiresAt,
          userIpAddress: this.c.get("ipAddress"),
        }),
      locale: this.c.get("i18n").resolveLocale(),
      subject: ({ i18n }) =>
        createTranslator(i18n)("core.auth.sso_confirm_email.email.subject"),
      to: address,
    });
  }
}
