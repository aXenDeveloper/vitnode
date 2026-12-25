import { z } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import { UserPresenceModel } from "@/models/user-presence";

export const presenceHeartbeatRoute = buildRoute({
  termsAcceptance: "exempt",
  route: {
    method: "post",
    description:
      "Keep the signed-in session online. Sent by open, visible tabs about once a minute; the member and the session come from the session cookie, never the body.",
    path: "/presence/heartbeat",
    request: {
      query: z.object({
        // Only ever lowers what is counted, so a client gains nothing by it.
        area: z.enum(["admin", "site"]).optional().openapi({
          description:
            "Where the visible tab is. `admin` (the AdminCP) keeps the member online but is not counted as a visit to the site",
        }),
      }),
    },
    responses: {
      204: { description: "Presence renewed" },
      401: { description: "Not signed in, or the session has expired" },
    },
  },
  handler: async c => {
    const user = c.get("user");
    const presence = new UserPresenceModel(c);
    const sessionId = await presence.currentSessionId();
    if (!(user && sessionId)) {
      throw new HTTPException(401, { message: "Unauthorized" });
    }

    await presence.heartbeat({
      area: c.req.valid("query").area,
      sessionId,
      userId: user.id,
    });

    return c.body(null, 204);
  },
});
