import { inArray } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_reactions } from "@/database/reactions";
import { reactionCatalogChangedEvent } from "@/events/reactions";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { forgetReactionCatalog } from "@/lib/reactions/catalog";
import { json } from "@/modules/reactions/reactions.schema";

import { hasExactIds, positionById, reorderRequest } from "../../reorder";
import { errorSchema } from "../reactions.schema";

export const reorderReactionsAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.reactions.canManage,
  route: {
    method: "put",
    path: "/reorder",
    description:
      "Set the order of every reaction at once (Admin only). `ids` must list each reaction exactly once",
    request: reorderRequest,
    responses: {
      200: { description: "Order saved" },
      400: json(errorSchema, "`ids` does not match the current reactions"),
      403: { description: "Access Denied" },
    },
  },
  handler: async c => {
    const { ids } = c.req.valid("json");
    const db = c.get("db");
    const current = await db
      .select({ id: core_reactions.id })
      .from(core_reactions);
    if (!hasExactIds(current, ids)) {
      return c.json({ error: "mismatch" }, 400);
    }

    await db.transaction(async tx => {
      await tx
        .update(core_reactions)
        .set({ position: positionById(core_reactions.id, ids) })
        .where(inArray(core_reactions.id, ids));
      await writeAuditLog(
        c,
        {
          action: "reaction.reordered",
          metadata: { order: ids },
          target: { type: "reaction" },
        },
        tx,
      );
    });
    await forgetReactionCatalog(c);
    await c.get("events").emit(reactionCatalogChangedEvent, {
      action: "reordered",
      reactionId: null,
    });

    return c.body(null, 200);
  },
});
