import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { setUserBlock, UserBlockError } from "@/lib/user-blocks/service";
import { requireSignedInUser } from "@/modules/users/passkeys/lib/failure";

import {
  zodBlockedUserIdParam,
  zodUserBlockError,
  zodUserBlockLevel,
} from "../blocks.schema";

const json = <Schema extends z.ZodType>(
  schema: Schema,
  description: string,
) => ({
  content: { "application/json": { schema } },
  description,
});

export const setUserBlockRoute = buildRoute({
  route: {
    method: "put",
    description:
      "Ignore or block a member, or change the level. Private: the member is never told. Staff can't be ignored or blocked. Idempotent",
    path: "/{userId}",
    request: {
      params: z.object({ userId: zodBlockedUserIdParam }),
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({ level: zodUserBlockLevel }),
          },
        },
      },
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
      const body = { error: error.code };
      switch (error.status) {
        case 400:
          return c.json(body, 400);
        case 403:
          return c.json(body, 403);
        case 404:
          return c.json(body, 404);
        case 409:
          return c.json(body, 409);
      }
    }
  },
});
