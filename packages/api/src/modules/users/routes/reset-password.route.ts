import type { Context } from "hono";

import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { createTranslator } from "use-intl";
import { z } from "zod";

import { buildRoute } from "@/builders";
import { core_users, core_users_forgot_password } from "@/database/users";
import { isAccountHeld } from "@/lib/account-holds/auth-state";
import { runAfterResponse } from "@/lib/after-response";
import { CONFIG } from "@/lib/config";
import { assertPasswordSignInEnabled } from "@/lib/password-sign-in";
import { matchesEmail, pickAccountForEmail } from "@/lib/user-email-lookup";
import { ForgotPasswordTokenModel } from "@/models/password";

import { USER_EMAIL_MAX_LENGTH } from "../lib/credential-limits";

export const resetPasswordRoute = buildRoute({
  termsAcceptance: "exempt",
  allowWhenOffline: true,
  route: {
    method: "post",
    description: "Request a password reset",
    path: "/reset-password",
    withCaptcha: true,
    request: {
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({
              email: z
                .email()
                .max(USER_EMAIL_MAX_LENGTH)
                .toLowerCase()
                .openapi({
                  example: "test@test.com",
                }),
            }),
          },
        },
      },
    },
    responses: {
      201: {
        description: "Email sent, if the address belongs to an account",
      },
      404: {
        description: "This install cannot send email, so it offers no reset",
      },
    },
  },
  handler: c => {
    assertPasswordSignInEnabled(c);

    if (!c.get("core").email?.adapter) {
      throw new HTTPException(404, {
        message: "Password reset is not available",
      });
    }

    const { email } = c.req.valid("json");
    // Run the same response path for every address, including during cooldown.
    runAfterResponse(
      c,
      issueReset(c, email).catch(async () => {
        await c.get("log").error("Could not issue a password reset email.");
      }),
    );
    return c.text("Email sent", 201);
  },
});

const issueReset = async (c: Context, email: string): Promise<void> => {
  const candidates = await c
    .get("db")
    .select({
      email: core_users.email,
      id: core_users.id,
      language: core_users.language,
    })
    .from(core_users)
    .where(matchesEmail(email))
    .limit(2);
  const findUser = pickAccountForEmail(candidates, email);

  if (!findUser) {
    return;
  }

  // Two values, deliberately: the raw token goes in the email and nowhere
  // else, and only its digest is written down. A reset row used to hold the
  // live token in plaintext, so anything that could read the table - a
  // read-replica, a backup, a leaked dump, a stray log line - could reset
  // every account on the install without knowing a single password.
  const tokens = new ForgotPasswordTokenModel();
  const resetToken = tokens.generateResetToken();
  const hashToken = tokens.hashResetToken(resetToken);

  const EXPIRES_AT = new Date(Date.now() + 30 * 60_000);
  const issued = await c.get("db").transaction(async tx => {
    // Serialize issuance with resets and address changes. Never send a new
    // link to an address that stopped belonging to the account.
    const [owner] = await tx
      .select({ email: core_users.email })
      .from(core_users)
      .where(eq(core_users.id, findUser.id))
      .for("update");
    if (owner?.email !== findUser.email) return false;
    // The visitor got the usual answer already; an account on hold just gets
    // no link.
    if (await isAccountHeld(tx, findUser.id)) return false;
    const [last] = await tx
      .select({ createdAt: core_users_forgot_password.createdAt })
      .from(core_users_forgot_password)
      .where(eq(core_users_forgot_password.userId, findUser.id))
      .limit(1);
    if (last && last.createdAt.getTime() > Date.now() - 5 * 60_000)
      return false;
    const values = {
      createdAt: new Date(),
      expiresAt: EXPIRES_AT,
      token: hashToken,
      ipAddress: c.get("ipAddress"),
    };
    await tx
      .insert(core_users_forgot_password)
      .values({ ...values, userId: findUser.id })
      .onConflictDoUpdate({
        target: core_users_forgot_password.userId,
        set: values,
      });
    return true;
  });
  if (!issued) return;

  // Send email
  const resetUrlNative = new URL(
    `login/reset-password?token=${encodeURIComponent(resetToken)}&userId=${findUser.id}`,
    CONFIG.web.href,
  );

  const { default: ResetPasswordEmailTemplate } =
    await import("@/emails/reset-password");
  await c.get("email").send({
    sensitive: true,
    user: {
      id: findUser.id,
      email: findUser.email,
      language: findUser.language,
    },
    content: props =>
      ResetPasswordEmailTemplate({
        ...props,
        resetUrl: resetUrlNative.href,
        expiryDate: EXPIRES_AT,
        userIpAddress: c.get("ipAddress"),
      }),
    subject: ({ i18n }) => {
      const t = createTranslator(i18n);

      return t("core.auth.reset_password.email.subject");
    },
  });

  c.get("email").flushAfterResponse();
};
