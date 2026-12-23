import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { requireModerator } from "@/lib/moderation/access";

import { applySanction } from "../lib/sanctions";
import { json } from "../moderation.schema";
import {
  body,
  commonResponses,
  idParams,
  sanctionInputSchema,
} from "../warnings.schema";

export const applySanctionRoute = buildRoute({
  route: {
    method: "post",
    path: "/members/{id}/sanctions",
    description:
      "Suspend a member, stop them from posting, or send what they post to review. Needs `can_manage_sanctions`; refuses the moderator themselves and protected members. The member is told which it is and when it ends, never the reason. Retrying with the same `idempotencyKey` returns the first result",
    request: { params: idParams, ...body(sanctionInputSchema) },
    responses: {
      201: json(
        z.object({
          /** `true` when this key had already been used. */
          duplicate: z.boolean(),
          sanctionId: z.number(),
          userId: z.number(),
        }),
        "Sanction applied",
      ),
      ...commonResponses,
    },
  },
  handler: async c => {
    const moderator = await requireModerator(c);

    return c.json(
      await applySanction(c, moderator, {
        ...c.req.valid("json"),
        userId: c.req.valid("param").id,
      }),
      201,
    );
  },
});
