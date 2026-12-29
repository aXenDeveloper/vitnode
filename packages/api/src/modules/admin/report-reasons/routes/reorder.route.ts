import { inArray } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_moderation_report_reasons } from "@/database/moderation";
import { moderationReportReasonReorderedEvent } from "@/events/moderation";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { errorSchema } from "@/modules/moderation/moderation.schema";
import { json } from "@/modules/openapi";

import { hasExactIds, positionById, reorderRequest } from "../../reorder";

export const reorderReportReasonsAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.report_reasons.canEdit,
  route: {
    method: "put",
    path: "/reorder",
    description:
      "Set the order of every report reason at once (Admin only). `ids` must list each reason exactly once",
    request: reorderRequest,
    responses: {
      200: { description: "Order saved" },
      400: json(errorSchema, "`ids` does not match the current reasons"),
      403: { description: "Access Denied" },
    },
  },
  handler: async c => {
    const { ids } = c.req.valid("json");
    const db = c.get("db");
    const current = await db
      .select({ id: core_moderation_report_reasons.id })
      .from(core_moderation_report_reasons);
    if (!hasExactIds(current, ids)) {
      return c.json({ error: "mismatch" }, 400);
    }

    await db.transaction(async tx => {
      await tx
        .update(core_moderation_report_reasons)
        .set({ position: positionById(core_moderation_report_reasons.id, ids) })
        .where(inArray(core_moderation_report_reasons.id, ids));
      await writeAuditLog(
        c,
        {
          action: "report_reason.reordered",
          metadata: { order: ids },
          target: { type: "report_reason" },
        },
        tx,
      );
    });
    await c
      .get("events")
      .emit(moderationReportReasonReorderedEvent, { reasonIds: ids });

    return c.body(null, 200);
  },
});
