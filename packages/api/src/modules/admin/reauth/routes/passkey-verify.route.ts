import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { AdminReauthModel } from "@/models/admin-reauth";
import { zodPasskeyAuthenticationResponseSchema } from "@/modules/users/passkeys/passkeys.schema";

import {
  noStore,
  REAUTH_ERROR_RESPONSES,
  reauthSuccessSchema,
  throttledResponse,
} from "../lib";

export const reauthPasskeyVerifyAdminRoute = buildRoute({
  adminAccess: {
    kind: "session",
    reason: "An administrator confirms their own identity on their own session",
  },
  route: {
    method: "post",
    description:
      "Finish confirming the identity of the signed-in administrator with a user-verified passkey. The challenge must come from this AdminCP session. Marks the session as recently authenticated; never starts or extends one.",
    path: "/passkey/verify",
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
      200: {
        content: { "application/json": { schema: reauthSuccessSchema } },
        description: "Identity confirmed",
      },
      403: REAUTH_ERROR_RESPONSES[403],
      429: REAUTH_ERROR_RESPONSES[429],
    },
  },
  handler: async c => {
    noStore(c);
    const { response } = c.req.valid("json");

    try {
      return c.json(
        await new AdminReauthModel(c).confirmPasskey(response),
        200,
      );
    } catch (error) {
      return throttledResponse(c, error);
    }
  },
});
