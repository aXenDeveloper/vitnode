import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_moderation_word_filters } from "@/database/content-filters";
import { wordFilterUpdatedEvent } from "@/events/spam";
import { auditDiff } from "@/lib/audit/diff";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { isUniqueViolation } from "@/lib/db-errors";
import { forgetWordFilters } from "@/lib/moderation/spam/settings";
import { errorSchema, json } from "@/modules/moderation/moderation.schema";

import { wordFilterValues } from "../lib/values";
import { idParams, wordFilterBody } from "../word-filters.schema";

export const updateWordFilterAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.word_filters.canManage,
  route: {
    method: "patch",
    path: "/{id}",
    description:
      "Edit a word filter (Admin only). Text saved earlier stays as it is",
    request: {
      params: idParams,
      body: {
        required: true,
        content: { "application/json": { schema: wordFilterBody } },
      },
    },
    responses: {
      200: json(z.object({ id: z.number() }), "Word filter updated"),
      403: { description: "Access Denied" },
      404: json(errorSchema, "Word filter not found"),
      409: json(errorSchema, "The same pattern and match already exist"),
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const values = wordFilterValues(c.req.valid("json"));

    const updated = await c
      .get("db")
      .transaction(async tx => {
        const [before] = await tx
          .select()
          .from(core_moderation_word_filters)
          .where(eq(core_moderation_word_filters.id, id))
          .limit(1)
          .for("update");
        if (!before) return "not_found" as const;

        await tx
          .update(core_moderation_word_filters)
          .set(values)
          .where(eq(core_moderation_word_filters.id, id));
        await writeAuditLog(
          c,
          {
            action: "word_filter.updated",
            changes: auditDiff({
              after: values,
              before: {
                action: before.action,
                applyToProfiles: before.applyToProfiles,
                enabled: before.enabled,
                match: before.match,
                pattern: before.pattern,
                replacement: before.replacement,
              },
            }),
            target: { id, label: values.pattern, type: "word_filter" },
          },
          tx,
        );

        return "updated" as const;
      })
      .catch((error: unknown) => {
        if (isUniqueViolation(error)) return "exists" as const;
        throw error;
      });
    if (updated === "not_found") return c.json({ error: updated }, 404);
    if (updated === "exists") return c.json({ error: updated }, 409);

    await forgetWordFilters(c);
    await c.get("events").emit(wordFilterUpdatedEvent, { filterId: id });

    return c.json({ id }, 200);
  },
});
