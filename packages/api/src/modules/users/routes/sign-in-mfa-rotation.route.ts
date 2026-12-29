import { z } from "zod";

import { buildRoute } from "@/builders";
import { zodAccountDeletionHold } from "@/lib/account-deletion/sign-in-hold";
import { json, jsonBody } from "@/modules/openapi";

import {
  MFA_INVALID,
  MFA_ROTATION_EXPIRED,
  zodMfaCode,
} from "../mfa/mfa.schema";

export const zodSignInMfaRotationSchema = z.object({
  /** The 6-digit code the new authenticator app shows now. */
  code: zodMfaCode,
  rotationToken: z.string().min(16).max(256),
});

export const signInMfaRotationRoute = buildRoute({
  termsAcceptance: "exempt",
  allowWhenOffline: true,
  route: {
    method: "post",
    description:
      "Finish a sign-in that answered `401 { error: 'mfa_rotation_required' }` with the first code of the new authenticator app. Replaces the imported one, which works until then, and answers ten recovery codes - shown once, never again. Then starts the session the first step would have started (AdminCP or normal). `rotationToken` works once, in the browser that started the sign-in, for 10 minutes and 5 wrong codes.",
    path: "/sign_in/mfa/rotation",
    request: {
      body: jsonBody(zodSignInMfaRotationSchema),
    },
    responses: {
      201: json(
        z.object({
          recoveryCodes: z.array(z.string()),
          signIn: z.discriminatedUnion("status", [
            z.object({ id: z.number(), status: z.literal("signed_in") }),
            z.object({
              hold: zodAccountDeletionHold,
              status: z.literal("deletion_hold"),
            }),
            z.object({ status: z.literal("sign_in_again") }),
          ]),
        }),
        "The new app is in use. `signed_in`: the session started. `deletion_hold`: the account is scheduled for deletion, and no session starts until `POST /sign_in/cancel-deletion` confirms with `hold.token`. `sign_in_again`: no session could be started; sign in with the new app",
      ),
      400: json(
        z.object({ error: z.literal(MFA_INVALID) }),
        "Wrong code; the token still works",
      ),
      403: {
        description:
          "The account may not sign in this way any more. Nothing was changed",
      },
      409: json(
        z.object({ error: z.literal(MFA_ROTATION_EXPIRED) }),
        "The token is expired, spent, unknown or from another browser. Nothing was changed: sign in again with the old app",
      ),
    },
  },
  handler: async c => {
    c.header("Cache-Control", "no-store");
    const { completeMfaRotation, finishRotatedSignIn } =
      await import("../mfa/lib/rotation");
    const rotated = await completeMfaRotation(c, c.req.valid("json"));
    if ("error" in rotated) {
      return rotated.error === MFA_INVALID
        ? c.json({ error: rotated.error }, 400)
        : c.json({ error: rotated.error }, 409);
    }

    return c.json(
      {
        recoveryCodes: rotated.recoveryCodes,
        signIn: await finishRotatedSignIn(c, rotated),
      },
      201,
    );
  },
});
