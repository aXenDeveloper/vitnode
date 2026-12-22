import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_users } from "@/database/users";
import { zodAccountDeletionHold } from "@/lib/account-deletion/sign-in-hold";
import {
  EMAIL_NOT_VERIFIED,
  mustVerifyEmail,
} from "@/models/email-verification";
import { PasskeyError, PasskeyModel } from "@/models/passkey";
import { completeSignIn } from "@/models/user/complete-sign-in";

import { MFA_REQUIRED_RESPONSE, mfaRequiredBody } from "../../mfa/mfa.schema";
import { passkeyFailure } from "../lib/failure";
import {
  PASSKEY_ERROR_RESPONSES,
  zodPasskeyAuthenticationResponseSchema,
  zodPasskeyErrorSchema,
} from "../passkeys.schema";

export const passkeyAuthenticationVerifyRoute = buildRoute({
  termsAcceptance: "exempt",
  allowWhenOffline: true,
  route: {
    method: "post",
    description:
      "Finish signing in with a passkey and start a normal session. Never starts an AdminCP session.",
    path: "/sign-in",
    request: {
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({
              response: zodPasskeyAuthenticationResponseSchema,
            }),
          },
        },
      },
    },
    responses: {
      201: {
        content: {
          "application/json": {
            schema: z.object({ id: z.number() }),
          },
        },
        description: "Signed in",
      },
      ...PASSKEY_ERROR_RESPONSES,
      ...MFA_REQUIRED_RESPONSE,
      403: {
        content: {
          "application/json": {
            schema: z.union([zodPasskeyErrorSchema, zodAccountDeletionHold]),
          },
        },
        description:
          "The passkey could not be verified or the email is not confirmed yet. `{ error: 'account_on_hold' }` when the passkey is right and the account is on hold. For an account scheduled for deletion: `{ error: 'account_deletion_pending', scheduledAt, token }`, and no session starts until `POST /sign_in/cancel-deletion` confirms with that token",
      },
    },
  },
  handler: async c => {
    const { response } = c.req.valid("json");

    try {
      const { userId } = await new PasskeyModel(c).verifyAuthentication(
        response,
        "authentication",
      );
      const [user] = await c
        .get("db")
        .select({ emailVerified: core_users.emailVerified })
        .from(core_users)
        .where(eq(core_users.id, userId))
        .limit(1);
      if (user && mustVerifyEmail(c, user)) {
        throw new PasskeyError(EMAIL_NOT_VERIFIED, 403);
      }

      const result = await completeSignIn(c, {
        admin: false,
        method: "passkey",
        userId,
      });
      if (result.kind === "mfa_required") {
        return c.json(mfaRequiredBody(result), 401);
      }
      if (result.kind === "deletion_hold") return c.json(result.hold, 403);

      return c.json({ id: userId }, 201);
    } catch (error) {
      return passkeyFailure(c, error);
    }
  },
});
