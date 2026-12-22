import { and, eq, gt } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";

import { buildRoute } from "@/builders";
import { core_users, core_users_forgot_password } from "@/database/users";
import {
  userEmailVerifiedEvent,
  userPasswordUpdatedEvent,
} from "@/events/users";
import { isAccountHeld } from "@/lib/account-holds/auth-state";
import { passwordChangedNotification } from "@/lib/notifications/core-types";
import { assertPasswordSignInEnabled } from "@/lib/password-sign-in";
import { sendSecurityAlert } from "@/lib/security-alerts";
import { ForgotPasswordTokenModel, PasswordModel } from "@/models/password";
import { finishSessionRevocation } from "@/models/session-revoke";
import { resetCredentials } from "@/models/user/reset-credentials";
import { zodNewPassword } from "@/modules/users/lib/new-password";

export const zodChangePasswordSchema = z.object({
  password: zodNewPassword,
  userId: z.number().openapi({ example: 123456 }),
  token: z.string().max(512).openapi({ example: "abcdefg12345" }),
});

export const changePasswordRoute = buildRoute({
  termsAcceptance: "exempt",
  route: {
    method: "post",
    description: "Change user password",
    path: "/change-password",
    request: {
      body: {
        required: true,
        content: {
          "application/json": {
            schema: zodChangePasswordSchema,
          },
        },
      },
    },
    responses: {
      201: {
        description: "Password changed",
      },
      400: {
        // Thrown by the handler below when the `userId` + `token` +
        // unexpired-`expiresAt` lookup finds nothing - a wrong link, a spent one,
        // or one older than thirty minutes. Declared so the status is part of the
        // route's contract rather than an undocumented throw a client has to
        // discover: `fetcher()` types `res.status` from this list, so a caller
        // cannot branch on a status the route does not admit to.
        description: "Invalid or expired token",
      },
    },
  },
  handler: async c => {
    assertPasswordSignInEnabled(c);
    const { password, userId, token } = c.req.valid("json");

    // The column holds a digest, never the token itself - see the reset route.
    // Matching on the digest is what lets the stored value be useless to anyone
    // who reads the table.
    const hashedToken = new ForgotPasswordTokenModel().hashResetToken(token);

    const db = c.get("db");
    const validToken = () =>
      and(
        eq(core_users_forgot_password.userId, userId),
        eq(core_users_forgot_password.token, hashedToken),
        gt(core_users_forgot_password.expiresAt, new Date()),
      );
    // Avoid a costly derivation on obviously invalid links. Only the conditional
    // delete inside the transaction grants permission to replace a password.
    const [candidate] = await db
      .select({ id: core_users_forgot_password.id })
      .from(core_users_forgot_password)
      .where(validToken())
      .limit(1);
    if (!candidate) throw new HTTPException(400, { message: "Invalid token" });
    const hashPassword = await new PasswordModel().encryptPassword(password);
    const { user, revoked } = await db.transaction(async tx => {
      const [owner] = await tx
        .select({
          id: core_users.id,
          email: core_users.email,
          emailVerified: core_users.emailVerified,
        })
        .from(core_users)
        .where(eq(core_users.id, userId))
        .for("update");
      const [spent] = await tx
        .delete(core_users_forgot_password)
        .where(validToken())
        .returning({ id: core_users_forgot_password.id });
      // Placing a hold deletes the link; checked again for one that got through.
      if (!owner || !spent || (await isAccountHeld(tx, userId)))
        throw new HTTPException(400, { message: "Invalid token" });
      await tx
        .update(core_users)
        .set({ password: hashPassword, emailVerified: true })
        .where(eq(core_users.id, userId));
      return { user: owner, revoked: await resetCredentials(tx, owner) };
    });
    await finishSessionRevocation(c, revoked);
    await sendSecurityAlert(c, async notifications =>
      notifications.publish({
        actorId: null,
        data: {},
        idempotencyKey: `password-changed:${userId}:${Date.now()}`,
        recipients: [userId],
        type: passwordChangedNotification,
      }),
    );
    await c.get("events").emit(userPasswordUpdatedEvent, { userId });

    if (!user.emailVerified) {
      await c
        .get("events")
        .emit(userEmailVerifiedEvent, { email: user.email, userId });
    }

    return c.text("Password changed", 201);
  },
});
