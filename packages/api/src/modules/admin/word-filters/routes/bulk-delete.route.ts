import { inArray } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_moderation_word_filters } from "@/database/content-filters";
import { wordFilterDeletedEvent } from "@/events/spam";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { forgetWordFilters } from "@/lib/moderation/spam/settings";
import { json, jsonBody } from "@/modules/openapi";

import {
  wordFilterBulkDeleteBody,
  wordFilterIdsResponse,
} from "../word-filters.schema";

export const bulkDeleteWordFiltersAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.word_filters.canManage,
  route: {
    method: "post",
    path: "/bulk-delete",
    description:
      "Delete many word filters (Admin only). Text saved earlier stays as it is. Unknown ids are skipped; the response lists the ids deleted",
    request: {
      body: jsonBody(wordFilterBulkDeleteBody),
    },
    responses: {
      200: json(wordFilterIdsResponse, "Word filters deleted"),
      403: { description: "Access Denied" },
    },
  },
  handler: async c => {
    const { ids } = c.req.valid("json");

    const deleted = await c.get("db").transaction(async tx => {
      const rows = await tx
        .delete(core_moderation_word_filters)
        .where(inArray(core_moderation_word_filters.id, ids))
        .returning({
          id: core_moderation_word_filters.id,
          pattern: core_moderation_word_filters.pattern,
        });

      for (const row of rows) {
        // One connection: a transaction runs its queries in order anyway.
        // react-doctor-disable-next-line react-doctor/async-await-in-loop
        await writeAuditLog(
          c,
          {
            action: "word_filter.deleted",
            target: { id: row.id, label: row.pattern, type: "word_filter" },
          },
          tx,
        );
      }

      return rows.map(row => row.id);
    });

    if (deleted.length > 0) {
      await forgetWordFilters(c);
      for (const filterId of deleted) {
        // Events go out one at a time, in order.
        // react-doctor-disable-next-line react-doctor/async-await-in-loop
        await c.get("events").emit(wordFilterDeletedEvent, { filterId });
      }
    }

    return c.json({ ids: deleted }, 200);
  },
});
