import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { requireModerator } from "@/lib/moderation/access";

import { revokeSanction } from "../lib/sanctions";
import { json } from "../moderation.schema";
import {
  body,
  commonResponses,
  idParams,
  revokeSchema,
} from "../warnings.schema";

export const revokeSanctionRoute = buildRoute({
  route: {
    method: "post",
    path: "/sanctions/{id}/revoke",
    description:
      "Lift one sanction of an account with a reason. Its other sanctions, and those of the member's roles, keep applying. A role's sanction is never found here",
    request: {
      params: idParams,
      ...body(
        revokeSchema.extend({
          /** The member it was opened for: refuses the sanction of anyone else. */
          userId: z.number().int().positive().optional(),
        }),
      ),
    },
    responses: {
      200: json(
        z.object({ sanctionId: z.number(), userId: z.number() }),
        "Sanction revoked",
      ),
      ...commonResponses,
    },
  },
  handler: async c => {
    const moderator = await requireModerator(c);
    const { id } = c.req.valid("param");

    return c.json(
      await revokeSanction(c, moderator, { id, ...c.req.valid("json") }),
      200,
    );
  },
});
