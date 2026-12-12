import { eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_moderation_bans } from "@/database/bans";
import { moderationBanDeletedEvent } from "@/events/moderation";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { forgetBanList } from "@/lib/moderation/ban-list.server";
import { json } from "@/modules/moderation/moderation.schema";

import { banErrorSchema, banIdParams } from "../bans.schema";

export const deleteBanAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.bans.canManage,
  route: {
    method: "delete",
    path: "/{id}",
    description:
      "Remove one entry from the ban list (Admin only). A suspension created with it stays",
    request: { params: banIdParams },
    responses: {
      200: { description: "Ban removed" },
      403: { description: "Access Denied" },
      404: json(banErrorSchema, "No such ban"),
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const table = core_moderation_bans;
    const deleted = await c.get("db").transaction(async tx => {
      const [row] = await tx
        .delete(table)
        .where(eq(table.id, id))
        .returning({ kind: table.kind, scope: table.scope });
      if (!row) return null;

      await writeAuditLog(
        c,
        {
          action: "ban.deleted",
          metadata: { kind: row.kind, scope: row.scope },
          target: { id, label: row.kind, type: "ban" },
        },
        tx,
      );

      return row;
    });
    if (!deleted) return c.json({ error: "not_found" }, 404);

    await forgetBanList(c);
    await c.get("events").emit(moderationBanDeletedEvent, {
      banId: id,
      kind: deleted.kind,
      scope: deleted.scope,
    });

    return c.body(null, 200);
  },
});
