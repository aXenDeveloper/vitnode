import { inArray } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_moderation_warning_reasons } from "@/database/warnings";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { errorSchema } from "@/modules/moderation/moderation.schema";
import { json } from "@/modules/openapi";

import { hasExactIds, positionById, reorderRequest } from "../../reorder";

export const reorderWarningReasonsAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.warning_settings.canManage,
  route: {
    method: "put",
    path: "/reasons/reorder",
    description:
      "Set the order of every warning reason at once (Admin only). `ids` must list each reason exactly once",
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
      .select({ id: core_moderation_warning_reasons.id })
      .from(core_moderation_warning_reasons);
    if (!hasExactIds(current, ids)) {
      return c.json({ error: "mismatch" }, 400);
    }

    await db.transaction(async tx => {
      await tx
        .update(core_moderation_warning_reasons)
        .set({
          position: positionById(core_moderation_warning_reasons.id, ids),
        })
        .where(inArray(core_moderation_warning_reasons.id, ids));
      await writeAuditLog(
        c,
        {
          action: "warning_reason.reordered",
          metadata: { order: ids },
          target: { type: "warning_reason" },
        },
        tx,
      );
    });

    return c.body(null, 200);
  },
});
