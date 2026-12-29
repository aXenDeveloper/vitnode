import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { requireModerator } from "@/lib/moderation/access";
import { json } from "@/modules/openapi";

import {
  eligibleReportAssignees,
  listModeratorCandidates,
} from "../lib/candidates";
import { loadReportPeople } from "../lib/people";
import { authorizeReport } from "../lib/reports";
import { reportIdParams, reportPersonSchema } from "../moderation.schema";
import { mutationResponses } from "../report-workflow.schema";

export const reportAssigneesRoute = buildRoute({
  route: {
    method: "get",
    path: "/reports/{id}/assignees",
    description: "Moderators who may manage this report, for reassignment",
    request: { params: reportIdParams },
    responses: {
      200: json(z.array(reportPersonSchema), "Eligible moderators"),
      401: mutationResponses[401],
      403: mutationResponses[403],
      404: mutationResponses[404],
    },
  },
  handler: async c => {
    const moderator = await requireModerator(c);
    const { id } = c.req.valid("param");
    const { report } = await authorizeReport(c, moderator, id, {
      manage: true,
    });
    const candidates = await listModeratorCandidates(c);

    const eligible = await eligibleReportAssignees(c, report, candidates);
    const people = await loadReportPeople(c, eligible);

    return c.json(
      eligible.flatMap(userId => {
        const person = people.get(userId);

        return person ? [person] : [];
      }),
      200,
    );
  },
});
