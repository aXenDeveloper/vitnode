import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { requireModerator } from "@/lib/moderation/access";
import { json } from "@/modules/openapi";

import { markAsSpammer } from "../lib/spammer";
import { errorSchema } from "../moderation.schema";
import { body } from "../warnings.schema";

export const markSpammerRoute = buildRoute({
  route: {
    method: "post",
    path: "/members/{userId}/spammer",
    description:
      "Mark a member as a spammer: suspend the account indefinitely, optionally reject pending submissions and queue every published record of theirs for hiding",
    request: {
      params: z.object({
        userId: z.coerce.number().int().positive().openapi({ example: 512 }),
      }),
      ...body(
        z.object({
          hideContent: z.boolean().default(true),
          rejectPending: z.boolean().optional(),
          staffNote: z.string().trim().max(1000).optional(),
        }),
      ),
    },
    responses: {
      202: json(
        z.object({
          hiddenCount: z.number(),
          rejectedCount: z.number(),
          sanctionId: z.number(),
        }),
        "Suspended; hiding runs as a background task",
      ),
      401: { description: "Sign in first" },
      403: json(errorSchema, "Not allowed, or a staff member or yourself"),
      409: json(errorSchema, "Already marked as spammer"),
      404: json(errorSchema, "No such member"),
    },
  },
  handler: async c => {
    const moderator = await requireModerator(c);
    const { userId } = c.req.valid("param");
    const { hideContent, rejectPending, staffNote } = c.req.valid("json");

    return c.json(
      await markAsSpammer(c, moderator, {
        hideContent,
        rejectPending: rejectPending ?? true,
        staffNote: staffNote ?? "",
        userId,
      }),
      202,
    );
  },
});
