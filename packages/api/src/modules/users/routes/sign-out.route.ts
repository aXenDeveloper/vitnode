import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { SessionModel } from "@/models/session";
import { SessionAdminModel } from "@/models/session-admin";

export const signOutRoute = buildRoute({
  termsAcceptance: "exempt",
  allowWhenOffline: true,
  route: {
    method: "delete",
    description:
      "Sign out of the normal session, or of the AdminCP one with `isAdmin`",
    path: "/sign_out",
    request: {
      body: {
        content: {
          "application/json": {
            schema: z.object({
              isAdmin: z.boolean().optional().openapi({
                example: false,
              }),
            }),
          },
        },
      },
    },
    responses: {
      200: {
        description: "User signed out",
      },
      403: {
        description: "Access Denied",
      },
    },
  },
  handler: async c => {
    const { isAdmin } = c.req.valid("json");
    if (isAdmin) {
      await new SessionAdminModel(c).deleteSession();

      return c.json({});
    }
    await new SessionModel(c).deleteSession();

    return c.json({});
  },
});
