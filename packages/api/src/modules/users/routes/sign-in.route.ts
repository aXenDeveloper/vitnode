import { z } from "zod";

import { buildRoute } from "@/builders";
import { zodAccountDeletionHold } from "@/lib/account-deletion/sign-in-hold";
import {
  ACCOUNT_ON_HOLD_BODY,
  unlessOnHold,
  zodAccountOnHold,
} from "@/lib/account-holds/auth-state";
import { assertPasswordSignInEnabled } from "@/lib/password-sign-in";
import {
  EMAIL_NOT_VERIFIED,
  mustVerifyEmail,
} from "@/models/email-verification";
import { UserModel } from "@/models/user";
import { completeSignIn } from "@/models/user/complete-sign-in";
import { checkPasswordSignIn } from "@/models/user/password-guard";

import {
  USER_EMAIL_MAX_LENGTH,
  USER_PASSWORD_MAX_LENGTH,
} from "../lib/credential-limits";
import { MFA_REQUIRED_RESPONSE, mfaRequiredBody } from "../mfa/mfa.schema";

export const zodSignInSchema = z.object({
  email: z.email().max(USER_EMAIL_MAX_LENGTH).toLowerCase().openapi({
    example: "test@test.com",
  }),
  password: z.string().max(USER_PASSWORD_MAX_LENGTH).openapi({
    example: "Test123!",
  }),
  isAdmin: z.boolean().optional().openapi({
    example: false,
  }),
});

export const signInRoute = buildRoute({
  termsAcceptance: "exempt",
  allowWhenOffline: true,
  route: {
    method: "post",
    description: "Sign in with email and password",
    path: "/sign_in",
    request: {
      body: {
        required: true,
        content: {
          "application/json": {
            schema: zodSignInSchema,
          },
        },
      },
    },
    responses: {
      403: {
        content: {
          "application/json": {
            schema: z.union([
              z.object({ error: z.literal(EMAIL_NOT_VERIFIED) }),
              zodAccountOnHold,
              zodAccountDeletionHold,
            ]),
          },
        },
        description:
          "Access Denied. Wrong credentials answer with no body; a correct password for an account whose email is not confirmed yet answers `{ error: 'email_not_verified' }`; for an account on hold it answers `{ error: 'account_on_hold' }`; for an account scheduled for deletion it answers `{ error: 'account_deletion_pending', scheduledAt, token }` and no session starts until `POST /sign_in/cancel-deletion` confirms with that token. An AdminCP sign-in of such an account answers with no body.",
      },
      201: {
        content: {
          "application/json": {
            schema: z.object({
              id: z.number(),
            }),
          },
        },
        description: "User signed in",
      },
      ...MFA_REQUIRED_RESPONSE,
    },
  },
  handler: async c => {
    const { password, isAdmin, email } = c.req.valid("json");
    if (!isAdmin) assertPasswordSignInEnabled(c);
    const signIn = new UserModel().signInWithPassword({ password, email, c });
    // The AdminCP sign-in answers a hold like a wrong password.
    const data = isAdmin ? await signIn : await unlessOnHold(signIn);
    if (!data) return c.json(ACCOUNT_ON_HOLD_BODY, 403);

    if (!isAdmin && mustVerifyEmail(c, data)) {
      return c.json({ error: EMAIL_NOT_VERIFIED } as const, 403);
    }

    const admin = isAdmin === true;
    const result = await completeSignIn(c, {
      admin,
      method: "password",
      userId: data.id,
    });
    await checkPasswordSignIn(c, data, admin, result);
    if (result.kind === "mfa_required") {
      return c.json(mfaRequiredBody(result), 401);
    }
    if (result.kind === "deletion_hold") return c.json(result.hold, 403);

    return c.json({ id: data.id }, 201);
  },
});
