import { eq } from "drizzle-orm";
import { z } from "zod";

import { buildRoute } from "@/builders";
import { core_users } from "@/database/users";
import { zodAccountDeletionHold } from "@/lib/account-deletion/sign-in-hold";
import { consumeMfaChallenge } from "@/models/mfa";
import { finishSignIn } from "@/models/user/complete-sign-in";
import { json, jsonBody } from "@/modules/openapi";

import {
  MFA_INVALID,
  MFA_LOCKED_RESPONSE,
  MFA_ROTATION_REQUIRED,
  zodMfaCode,
  zodMfaRotationRequired,
} from "../mfa/mfa.schema";

export const zodSignInMfaSchema = z.object({
  challengeToken: z.string().min(16).max(256),
  /** A 6-digit authenticator code or an unused recovery code. */
  code: zodMfaCode,
});

export const signInMfaRoute = buildRoute({
  termsAcceptance: "exempt",
  allowWhenOffline: true,
  route: {
    method: "post",
    description:
      "Finish a sign-in that answered `401 { error: 'mfa_required' }` with an authenticator or recovery code. The challenge works once, in the browser that started it, for 5 minutes and 5 wrong codes. Starts the session the first step would have started (AdminCP or normal).",
    path: "/sign_in/mfa",
    request: {
      body: jsonBody(zodSignInMfaSchema),
    },
    responses: {
      201: json(
        z.object({
          id: z.number(),
          /** Set when a recovery code was used: how many are left. */
          recoveryCodesLeft: z.number().int().nullable(),
        }),
        "Signed in",
      ),
      400: json(
        z.object({ error: z.literal(MFA_INVALID) }),
        "Wrong code, or the challenge is expired, spent, unknown or from another browser - one answer for all",
      ),
      401: json(
        zodMfaRotationRequired,
        "The code is right, but the authenticator came with an imported account and has to be replaced. No session started; show `secret` and `uri` once and finish with `POST /users/sign_in/mfa/rotation`. The old app works until then",
      ),
      403: json(
        zodAccountDeletionHold,
        "The account is scheduled for deletion. No session starts until `POST /sign_in/cancel-deletion` confirms with `token`. An AdminCP sign-in answers with no body",
      ),
      ...MFA_LOCKED_RESPONSE,
    },
  },
  handler: async c => {
    const challenge = await consumeMfaChallenge(c, c.req.valid("json"));
    if (!challenge) return c.json({ error: MFA_INVALID }, 400);
    if (challenge.kind === "rotation_required") {
      const { expiresAt, rotationToken, secret, userId } = challenge;
      const [user] = await c
        .get("db")
        .select({ email: core_users.email })
        .from(core_users)
        .where(eq(core_users.id, userId))
        .limit(1);
      const { describeSecret } = await import("../mfa/lib/totp-setup");
      c.header("Cache-Control", "no-store");

      return c.json(
        {
          error: MFA_ROTATION_REQUIRED,
          expiresAt: expiresAt.toISOString(),
          rotationToken,
          ...(await describeSecret(c, { email: user.email, secret })),
        },
        401,
      );
    }

    const result = await finishSignIn(c, {
      ...challenge,
      secondFactor: true,
    });
    await challenge.checkPassword(result);
    if (result.kind === "deletion_hold") return c.json(result.hold, 403);

    return c.json(
      {
        id: challenge.userId,
        recoveryCodesLeft: challenge.recoveryCodesLeft,
      },
      201,
    );
  },
});
