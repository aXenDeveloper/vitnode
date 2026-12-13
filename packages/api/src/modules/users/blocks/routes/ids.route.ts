import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { loadUserBlockIds } from "@/lib/user-blocks/server";
import { requireSignedInUser } from "@/modules/users/passkeys/lib/failure";

import { userBlocksResponseHeaders } from "../blocks.schema";

export const userBlockIdsRoute = buildRoute({
  route: {
    method: "get",
    description:
      "Ids of the members the signed-in member ignores (`ignored`, every level) and blocks (`blocked`, a subset), for collapsing their content in the browser.",
    path: "/ids",
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({
              blocked: z.array(z.number().int()),
              ignored: z.array(z.number().int()),
            }),
          },
        },
        description: "The member's ignored and blocked ids",
      },
      401: { description: "Not signed in" },
    },
  },
  handler: async c => {
    const user = requireSignedInUser(c.get("user"));
    const ids = await loadUserBlockIds(c, user.id);

    return c.json(ids, 200, userBlocksResponseHeaders);
  },
});
