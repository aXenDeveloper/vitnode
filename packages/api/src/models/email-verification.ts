import type { Context } from "hono";

import { and, eq, gt, sql } from "drizzle-orm";
import crypto from "node:crypto";
import { createTranslator } from "use-intl";

import { core_users, core_users_confirm_emails } from "@/database/users";
import { userEmailVerifiedEvent } from "@/events/users";
import { isAccountHeld } from "@/lib/account-holds/auth-state";
import { CONFIG } from "@/lib/config";

import { invalidateSessionCacheForUser } from "./session-revoke";

export const EMAIL_VERIFICATION_TTL_MS = 1000 * 60 * 60 * 24;

export const EMAIL_VERIFICATION_RESEND_COOLDOWN_MS = 1000 * 60 * 5;

export const EMAIL_NOT_VERIFIED = "email_not_verified";

export const isEmailVerificationRequired = (c: Context): boolean =>
  Boolean(c.get("core").email?.adapter);

export const mustVerifyEmail = (
  c: Context,
  user: { emailVerified: boolean },
): boolean => isEmailVerificationRequired(c) && !user.emailVerified;

export interface EmailVerificationRecipient {
  email: string;
  id: number;
  language: string;
  name: string;
}

export class EmailVerificationModel {
  constructor(c: Context) {
    this.c = c;
  }

  protected readonly c: Context;

  generateToken(): string {
    return crypto.randomBytes(32).toString("base64url");
  }

  hashToken(token: string): string {
    return crypto.createHash("sha256").update(token).digest("hex");
  }

  async send(
    user: EmailVerificationRecipient,
    { respectCooldown = false }: { respectCooldown?: boolean } = {},
  ): Promise<boolean> {
    const db = this.c.get("db");
    const token = this.generateToken();
    const expiresAt = new Date(Date.now() + EMAIL_VERIFICATION_TTL_MS);

    const issuedNow = await db.transaction(async tx => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${`verify-email:${user.id}`}))`,
      );

      // Read again under the lock: an administrator may have changed or
      // confirmed the address since the caller looked.
      const [owner] = await tx
        .select({
          email: core_users.email,
          emailVerified: core_users.emailVerified,
        })
        .from(core_users)
        .where(eq(core_users.id, user.id))
        .for("update");
      if (owner?.email !== user.email || owner.emailVerified) return false;
      if (await isAccountHeld(tx, user.id)) return false;

      if (respectCooldown) {
        const issued = await tx
          .select({ createdAt: core_users_confirm_emails.createdAt })
          .from(core_users_confirm_emails)
          .where(eq(core_users_confirm_emails.userId, user.id));
        const cooldownStart =
          Date.now() - EMAIL_VERIFICATION_RESEND_COOLDOWN_MS;

        if (issued.some(row => row.createdAt.getTime() > cooldownStart)) {
          return false;
        }
      }

      await tx
        .delete(core_users_confirm_emails)
        .where(eq(core_users_confirm_emails.userId, user.id));
      await tx.insert(core_users_confirm_emails).values({
        userId: user.id,
        token: this.hashToken(token),
        expiresAt,
        ipAddress: this.c.get("ipAddress"),
      });

      return true;
    });
    if (!issuedNow) return false;

    const verifyUrl = new URL(
      `login/verify-email?token=${encodeURIComponent(token)}`,
      CONFIG.web.href,
    );

    const { default: VerifyEmailTemplate } =
      await import("@/emails/verify-email");
    await this.c.get("email").send({
      sensitive: true,
      user: {
        id: user.id,
        email: user.email,
        language: user.language,
        name: user.name,
      },
      content: props =>
        VerifyEmailTemplate({
          ...props,
          verifyUrl: verifyUrl.href,
          expiryDate: expiresAt,
          userIpAddress: this.c.get("ipAddress"),
        }),
      subject: ({ i18n }) =>
        createTranslator(i18n)("core.auth.verify_email.email.subject"),
    });

    return true;
  }

  async verify(token: string): Promise<null | { email: string; id: number }> {
    const db = this.c.get("db");

    const validToken = and(
      eq(core_users_confirm_emails.token, this.hashToken(token)),
      gt(core_users_confirm_emails.expiresAt, new Date()),
    );
    const [candidate] = await db
      .select({ userId: core_users_confirm_emails.userId })
      .from(core_users_confirm_emails)
      .where(validToken)
      .limit(1);
    if (!candidate) return null;

    const user = await db.transaction(async tx => {
      const [owner] = await tx
        .select({ id: core_users.id })
        .from(core_users)
        .where(eq(core_users.id, candidate.userId))
        .for("update");
      if (!owner || (await isAccountHeld(tx, owner.id))) return null;

      // Only the delete spends the link: two requests cannot both pass.
      const [spent] = await tx
        .delete(core_users_confirm_emails)
        .where(validToken)
        .returning({ id: core_users_confirm_emails.id });
      if (!spent) return null;

      const [verified] = await tx
        .update(core_users)
        .set({ emailVerified: true })
        .where(eq(core_users.id, owner.id))
        .returning({ email: core_users.email, id: core_users.id });
      await tx
        .delete(core_users_confirm_emails)
        .where(eq(core_users_confirm_emails.userId, owner.id));

      return verified ?? null;
    });
    if (!user) return null;

    await invalidateSessionCacheForUser(this.c, user.id);
    await this.c.get("events").emit(userEmailVerifiedEvent, {
      email: user.email,
      userId: user.id,
    });

    return user;
  }
}
