import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { isStaff } from "@/lib/check-staff-permission";
import { PasskeyError, PasskeyModel } from "@/models/passkey";
import { completeSignIn } from "@/models/user/complete-sign-in";

import { MFA_REQUIRED_RESPONSE, mfaRequiredBody } from "../../mfa/mfa.schema";
import { passkeyFailure } from "../lib/failure";
import {
  PASSKEY_ERROR_RESPONSES,
  zodPasskeyAuthenticationResponseSchema,
} from "../passkeys.schema";

export const passkeyAdminSignInVerifyRoute = buildRoute({
  termsAcceptance: "exempt",
  allowWhenOffline: true,
  route: {
    method: "post",
    description:
      "Finish signing in to the AdminCP with a user-verified passkey and start an AdminCP session. The account must hold staff access right now; a public session is never read or upgraded.",
    path: "/admin-sign-in",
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
        description: "Signed in to the AdminCP",
      },
      ...PASSKEY_ERROR_RESPONSES,
      ...MFA_REQUIRED_RESPONSE,
    },
  },
  handler: async c => {
    const { response } = c.req.valid("json");

    try {
      const { userId } = await new PasskeyModel(c).verifyAuthentication(
        response,
        "admin_sign_in",
      );
      if (!(await isStaff(c, { live: true, type: "admin", userId }))) {
        throw new PasskeyError("not_staff", 403);
      }
      const result = await completeSignIn(c, {
        admin: true,
        method: "passkey",
        userId,
      });
      if (result.kind === "mfa_required") {
        return c.json(mfaRequiredBody(result), 401);
      }

      return c.json({ id: userId }, 201);
    } catch (error) {
      return passkeyFailure(c, error);
    }
  },
});
