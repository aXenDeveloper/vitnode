import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_moderation_word_filters } from "@/database/content-filters";
import { wordFilterDeletedEvent } from "@/events/spam";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { forgetWordFilters } from "@/lib/moderation/spam/settings";
import { errorSchema } from "@/modules/moderation/moderation.schema";
import { json } from "@/modules/openapi";

import { idParams } from "../word-filters.schema";

export const deleteWordFilterAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.word_filters.canManage,
  route: {
    method: "delete",
    path: "/{id}",
    description:
      "Delete a word filter (Admin only). Text saved earlier stays as it is",
    request: { params: idParams },
    responses: {
      200: json(z.object({ id: z.number() }), "Word filter deleted"),
      403: { description: "Access Denied" },
      404: json(errorSchema, "Word filter not found"),
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");

    const deleted = await c.get("db").transaction(async tx => {
      const [row] = await tx
        .delete(core_moderation_word_filters)
        .where(eq(core_moderation_word_filters.id, id))
        .returning({
          id: core_moderation_word_filters.id,
          pattern: core_moderation_word_filters.pattern,
        });
      if (!row) return null;

      await writeAuditLog(
        c,
        {
          action: "word_filter.deleted",
          target: { id, label: row.pattern, type: "word_filter" },
        },
        tx,
      );

      return row;
    });
    if (!deleted) return c.json({ error: "not_found" }, 404);

    await forgetWordFilters(c);
    await c.get("events").emit(wordFilterDeletedEvent, { filterId: id });

    return c.json({ id }, 200);
  },
});
