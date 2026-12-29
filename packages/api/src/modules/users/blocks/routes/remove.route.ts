import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { removeUserBlock } from "@/lib/user-blocks/service";
import { requireSignedInUser } from "@/modules/users/passkeys/lib/failure";

import { zodBlockedUserIdParam } from "../blocks.schema";

export const removeUserBlockRoute = buildRoute({
  route: {
    method: "delete",
    description:
      "Stop ignoring or blocking a member. Idempotent: answers the same when there was nothing to remove.",
    path: "/{userId}",
    request: {
      params: z.object({ userId: zodBlockedUserIdParam }),
    },
    responses: {
      200: { description: "The member is no longer ignored or blocked" },
      401: { description: "Not signed in" },
    },
  },
  handler: async c => {
    const user = requireSignedInUser(c.get("user"));
    const { userId } = c.req.valid("param");

    await removeUserBlock(c, {
      blockedUserId: Number(userId),
      userId: user.id,
    });

    return c.body(null, 200);
  },
});
