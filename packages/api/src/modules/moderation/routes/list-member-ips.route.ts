import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { requireModerator } from "@/lib/moderation/access";

import { loadMemberBanCandidates } from "../lib/manual-sanctions";
import { json, reportPersonSchema } from "../moderation.schema";
import { commonResponses, idParams } from "../warnings.schema";

export const listMemberIpsRoute = buildRoute({
  route: {
    method: "get",
    path: "/members/{id}/ips",
    description:
      "What the suspend dialog can ban with a suspension: the member's email and the IPs they were last seen on, newest first, each with how many other accounts used it. Needs `can_manage_sanctions`",
    request: { params: idParams },
    responses: {
      200: json(
        z.object({
          email: z.string(),
          ips: z.array(
            z.object({
              ipAddress: z.string(),
              lastSeen: z.date().nullable(),
              registration: z.boolean(),
              otherAccounts: z.number(),
              others: z.array(reportPersonSchema),
            }),
          ),
        }),
        "The member's email and known IPs",
      ),
      401: commonResponses[401],
      403: commonResponses[403],
      404: commonResponses[404],
    },
  },
  handler: async c => {
    const moderator = await requireModerator(c);
    const { id } = c.req.valid("param");

    return c.json(await loadMemberBanCandidates(c, moderator, id), 200);
  },
});
