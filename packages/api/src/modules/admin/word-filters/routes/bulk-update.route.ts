import { inArray } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_moderation_word_filters } from "@/database/content-filters";
import { wordFilterUpdatedEvent } from "@/events/spam";
import { auditDiff } from "@/lib/audit/diff";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { forgetWordFilters } from "@/lib/moderation/spam/settings";
import { json, jsonBody } from "@/modules/openapi";

import {
  wordFilterBulkUpdateBody,
  wordFilterIdsResponse,
} from "../word-filters.schema";

export const bulkUpdateWordFiltersAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.word_filters.canManage,
  route: {
    method: "patch",
    path: "/bulk",
    description:
      "Turn many word filters on or off and/or set their action (Admin only). Moving a filter off `replace` clears its replacement. Unknown ids are skipped; the response lists the ids changed",
    request: {
      body: jsonBody(wordFilterBulkUpdateBody),
    },
    responses: {
      200: json(wordFilterIdsResponse, "Word filters updated"),
      403: { description: "Access Denied" },
    },
  },
  handler: async c => {
    const { action, enabled, ids } = c.req.valid("json");

    const changed = await c.get("db").transaction(async tx => {
      const rows = await tx
        .select()
        .from(core_moderation_word_filters)
        .where(inArray(core_moderation_word_filters.id, ids))
        .for("update");
      if (rows.length === 0) return [];

      const patch = {
        ...(enabled === undefined ? {} : { enabled }),
        ...(action === undefined
          ? {}
          : action === "replace"
            ? { action }
            : { action, replacement: null }),
      };
      await tx
        .update(core_moderation_word_filters)
        .set(patch)
        .where(
          inArray(
            core_moderation_word_filters.id,
            rows.map(row => row.id),
          ),
        );

      for (const row of rows) {
        const before = {
          action: row.action,
          enabled: row.enabled,
          replacement: row.replacement,
        };
        // One connection: a transaction runs its queries in order anyway.
        // react-doctor-disable-next-line react-doctor/async-await-in-loop
        await writeAuditLog(
          c,
          {
            action: "word_filter.updated",
            changes: auditDiff({ after: { ...before, ...patch }, before }),
            target: { id: row.id, label: row.pattern, type: "word_filter" },
          },
          tx,
        );
      }

      return rows.map(row => row.id);
    });

    if (changed.length > 0) {
      await forgetWordFilters(c);
      for (const filterId of changed) {
        // Events go out one at a time, in order.
        // react-doctor-disable-next-line react-doctor/async-await-in-loop
        await c.get("events").emit(wordFilterUpdatedEvent, { filterId });
      }
    }

    return c.json({ ids: changed }, 200);
  },
});
