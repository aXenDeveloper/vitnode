import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { AdminReauthModel } from "@/models/admin-reauth";
import { USER_PASSWORD_MAX_LENGTH } from "@/modules/users/lib/credential-limits";

import {
  noStore,
  REAUTH_ERROR_RESPONSES,
  reauthSuccessSchema,
  throttledResponse,
} from "../lib";

export const reauthPasswordAdminRoute = buildRoute({
  adminAccess: {
    kind: "session",
    reason: "An administrator confirms their own identity on their own session",
  },
  route: {
    method: "post",
    description:
      "Confirm the identity of the signed-in administrator with their current password. Marks the current AdminCP session as recently authenticated; never starts, extends or restarts a session. Any administrator may confirm their own session.",
    path: "/password",
    request: {
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({
              password: z.string().min(1).max(USER_PASSWORD_MAX_LENGTH),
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
    const { password } = c.req.valid("json");

    try {
      return c.json(
        await new AdminReauthModel(c).confirmPassword(password),
        200,
      );
    } catch (error) {
      return throttledResponse(c, error);
    }
  },
});
