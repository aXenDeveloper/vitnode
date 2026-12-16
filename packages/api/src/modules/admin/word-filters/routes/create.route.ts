import { z } from "@hono/zod-openapi";
import { count } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_moderation_word_filters } from "@/database/content-filters";
import { wordFilterCreatedEvent } from "@/events/spam";
import { auditDiff } from "@/lib/audit/diff";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { isUniqueViolation } from "@/lib/db-errors";
import { WORD_FILTER_LIMITS } from "@/lib/moderation/spam/const";
import { forgetWordFilters } from "@/lib/moderation/spam/settings";
import { errorSchema, json } from "@/modules/moderation/moderation.schema";

import { wordFilterValues } from "../lib/values";
import { wordFilterBody } from "../word-filters.schema";

export const createWordFilterAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.word_filters.canManage,
  route: {
    method: "post",
    path: "/create",
    description: `Add a word filter (Admin only). It applies to the next save. There can be at most ${WORD_FILTER_LIMITS.maxFilters} filters`,
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: wordFilterBody } },
      },
    },
    responses: {
      201: json(z.object({ id: z.number() }), "Word filter created"),
      403: { description: "Access Denied" },
      409: json(
        errorSchema,
        "The same pattern and match already exist (`exists`), or the list is full (`limit_reached`)",
      ),
    },
  },
  handler: async c => {
    const values = wordFilterValues(c.req.valid("json"));

    const created = await c
      .get("db")
      .transaction(async tx => {
        const [{ total }] = await tx
          .select({ total: count() })
          .from(core_moderation_word_filters);
        if (total >= WORD_FILTER_LIMITS.maxFilters) return "limit_reached";

        const [row] = await tx
          .insert(core_moderation_word_filters)
          .values(values)
          .returning({ id: core_moderation_word_filters.id });
        await writeAuditLog(
          c,
          {
            action: "word_filter.created",
            changes: auditDiff({ after: values, before: null }),
            target: { id: row.id, label: values.pattern, type: "word_filter" },
          },
          tx,
        );

        return row;
      })
      .catch((error: unknown) => {
        if (isUniqueViolation(error)) return "exists" as const;
        throw error;
      });
    if (typeof created === "string") return c.json({ error: created }, 409);

    await forgetWordFilters(c);
    await c
      .get("events")
      .emit(wordFilterCreatedEvent, { filterId: created.id });

    return c.json({ id: created.id }, 201);
  },
});
