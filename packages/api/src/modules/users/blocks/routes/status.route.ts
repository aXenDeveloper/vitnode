import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { isBlockedByMember } from "@/lib/user-blocks/server";
import { requireSignedInUser } from "@/modules/users/passkeys/lib/failure";

import {
  userBlocksResponseHeaders,
  zodBlockedUserIdParam,
} from "../blocks.schema";

export const userBlockStatusRoute = buildRoute({
  route: {
    method: "get",
    description:
      "Whether the member has blocked the signed-in member, who then can't open their profile. Staff are never blocked.",
    path: "/{userId}/status",
    request: {
      params: z.object({ userId: zodBlockedUserIdParam }),
    },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({ blocksYou: z.boolean() }),
          },
        },
        description: "The member's block towards the signed-in member",
      },
      401: { description: "Not signed in" },
    },
  },
  handler: async c => {
    const user = requireSignedInUser(c.get("user"));
    const { userId } = c.req.valid("param");
    const blocksYou = await isBlockedByMember(c, {
      memberId: Number(userId),
      viewerId: user.id,
    });

    return c.json({ blocksYou }, 200, userBlocksResponseHeaders);
  },
});
