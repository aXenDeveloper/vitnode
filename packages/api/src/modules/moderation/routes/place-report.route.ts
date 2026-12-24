import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { moderationReportReorderedEvent } from "@/events/moderation";
import { requireModerator } from "@/lib/moderation/access";

import { placeReport } from "../lib/report-rank";
import { authorizeReport, reportError } from "../lib/reports";
import { errorSchema, json, reportIdParams } from "../moderation.schema";
import { body, placementBody } from "../report-workflow.schema";

export const placeReportRoute = buildRoute({
  route: {
    method: "post",
    path: "/reports/{id}/place",
    description:
      "Put a report directly above or below another one on the ModCP board. Every moderator sees the new order",
    request: { params: reportIdParams, ...body(placementBody) },
    responses: {
      200: json(z.object({ id: z.number() }), "The report was moved"),
      400: json(errorSchema, "A report can't be placed next to itself"),
      401: { description: "Sign in first" },
      403: json(errorSchema, "The moderator may not manage this report"),
      404: json(
        errorSchema,
        "One of the reports is gone, or not one this moderator may see",
      ),
    },
  },
  handler: async c => {
    const moderator = await requireModerator(c);
    const { id } = c.req.valid("param");
    const { anchorId, side } = c.req.valid("json");
    if (anchorId === id) throw reportError(400, { error: "same_report" });

    await authorizeReport(c, moderator, id, { manage: true });
    await authorizeReport(c, moderator, anchorId);

    await c.get("db").transaction(async tx => {
      await placeReport(tx, { anchorId, reportId: id, side });
    });

    await c
      .get("events")
      .emit(moderationReportReorderedEvent, { anchorId, reportId: id, side });

    return c.json({ id }, 200);
  },
});
