import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { setUserBlock, UserBlockError } from "@/lib/user-blocks/service";
import { json, jsonBody } from "@/modules/openapi";
import { requireSignedInUser } from "@/modules/users/passkeys/lib/failure";

import {
  zodBlockedUserIdParam,
  zodUserBlockError,
  zodUserBlockLevel,
} from "../blocks.schema";

export const setUserBlockRoute = buildRoute({
  route: {
    method: "put",
    description:
      "Ignore or block a member, or change the level. Private: the member is never told. Staff can't be ignored or blocked. Idempotent",
    path: "/{userId}",
    request: {
      params: z.object({ userId: zodBlockedUserIdParam }),
      body: jsonBody(z.object({ level: zodUserBlockLevel })),
    },
    responses: {
      200: json(z.object({ level: zodUserBlockLevel }), "The level now set"),
      400: json(zodUserBlockError, "The member themself (`cannot_block_self`)"),
      401: { description: "Not signed in" },
      403: json(
        zodUserBlockError,
        "The member is staff (`cannot_block_staff`)",
      ),
      404: json(zodUserBlockError, "No such member (`not_found`)"),
      409: json(
        zodUserBlockError,
        "The list already holds 1,000 members (`limit_reached`)",
      ),
    },
  },
  handler: async c => {
    const user = requireSignedInUser(c.get("user"));
    const { userId } = c.req.valid("param");
    const { level } = c.req.valid("json");

    try {
      const result = await setUserBlock(c, {
        blockedUserId: Number(userId),
        level,
        userId: user.id,
      });

      return c.json(result, 200);
    } catch (error) {
      if (!(error instanceof UserBlockError)) throw error;

      return c.json({ error: error.code }, error.status);
    }
  },
});
