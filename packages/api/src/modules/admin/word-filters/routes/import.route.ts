import { z } from "@hono/zod-openapi";
import { sql } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_moderation_word_filters } from "@/database/content-filters";
import { wordFilterCreatedEvent, wordFilterUpdatedEvent } from "@/events/spam";
import { auditDiff } from "@/lib/audit/diff";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { isUniqueViolation } from "@/lib/db-errors";
import { WORD_FILTER_LIMITS } from "@/lib/moderation/spam/const";
import { forgetWordFilters } from "@/lib/moderation/spam/settings";
import { errorSchema } from "@/modules/moderation/moderation.schema";
import { json, jsonBody } from "@/modules/openapi";

import { savedWordFilterValues, wordFilterValues } from "../lib/values";
import { wordFilterImportBody } from "../word-filters.schema";

const keyOf = (row: { match: string; pattern: string }) =>
  `${row.match}:${row.pattern}`;

export const importWordFiltersAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.word_filters.canManage,
  route: {
    method: "post",
    path: "/import",
    description: `Add many word filters at once (Admin only). A filter whose pattern and match are already saved is skipped, or with \`overwrite\` takes the imported settings; repeats inside the request count once. All or nothing: past ${WORD_FILTER_LIMITS.maxFilters} filters nothing is saved`,
    request: {
      body: jsonBody(wordFilterImportBody),
    },
    responses: {
      200: json(
        z.object({
          created: z.array(z.number()),
          updated: z.array(z.number()),
        }),
        "Word filters imported",
      ),
      403: { description: "Access Denied" },
      409: json(
        errorSchema,
        "The import would pass the filter limit (`limit_reached`), or a filter was saved meanwhile (`exists`)",
      ),
    },
  },
  handler: async c => {
    const { filters, overwrite } = c.req.valid("json");

    const result = await c
      .get("db")
      .transaction(async tx => {
        const saved = await tx
          .select()
          .from(core_moderation_word_filters)
          .for("update");
        const savedByKey = new Map(saved.map(row => [keyOf(row), row]));
        const seen = new Set<string>();
        const inserts: ReturnType<typeof wordFilterValues>[] = [];
        const updates: {
          before: (typeof saved)[number];
          values: ReturnType<typeof wordFilterValues>;
        }[] = [];

        for (const body of filters) {
          const values = wordFilterValues(body);
          const key = keyOf(values);
          if (seen.has(key)) continue;
          seen.add(key);
          const before = savedByKey.get(key);
          if (!before) inserts.push(values);
          else if (overwrite) updates.push({ before, values });
        }

        if (saved.length + inserts.length > WORD_FILTER_LIMITS.maxFilters) {
          return "limit_reached" as const;
        }

        const created =
          inserts.length > 0
            ? await tx
                .insert(core_moderation_word_filters)
                .values(inserts)
                .returning({
                  id: core_moderation_word_filters.id,
                  pattern: core_moderation_word_filters.pattern,
                })
            : [];
        for (const [index, row] of created.entries()) {
          // One connection: a transaction runs its queries in order anyway.
          // react-doctor-disable-next-line react-doctor/async-await-in-loop
          await writeAuditLog(
            c,
            {
              action: "word_filter.created",
              changes: auditDiff({ after: inserts[index], before: null }),
              target: { id: row.id, label: row.pattern, type: "word_filter" },
            },
            tx,
          );
        }

        // A matched pattern and match mode are already identical. Keep
        // per-filter audit entries and events in the original input order.
        if (updates.length) {
          const rows = updates.map(
            ({ before, values }) =>
              sql`(${before.id}::integer, ${values.action}::text, ${values.applyToProfiles}::boolean, ${values.enabled}::boolean, ${values.replacement}::text)`,
          );
          await tx.execute(sql`UPDATE ${core_moderation_word_filters} AS f
             SET action = v.action, "applyToProfiles" = v.profiles,
                 enabled = v.enabled, replacement = v.replacement,
                 "updatedAt" = ${new Date().toISOString()}::timestamp
             FROM (VALUES ${sql.join(rows, sql`, `)}) AS v(id,action,profiles,enabled,replacement)
             WHERE f.id = v.id`);
        }
        for (const { before, values } of updates) {
          // One connection: a transaction runs its queries in order anyway.
          // react-doctor-disable-next-line react-doctor/async-await-in-loop
          await writeAuditLog(
            c,
            {
              action: "word_filter.updated",
              changes: auditDiff({
                after: values,
                before: savedWordFilterValues(before),
              }),
              target: {
                id: before.id,
                label: values.pattern,
                type: "word_filter",
              },
            },
            tx,
          );
        }

        return {
          created: created.map(row => row.id),
          updated: updates.map(({ before }) => before.id),
        };
      })
      .catch((error: unknown) => {
        if (isUniqueViolation(error)) return "exists" as const;
        throw error;
      });
    if (typeof result === "string") return c.json({ error: result }, 409);

    if (result.created.length + result.updated.length > 0) {
      await forgetWordFilters(c);
      for (const filterId of result.created) {
        // Events go out one at a time, in order.
        // react-doctor-disable-next-line react-doctor/async-await-in-loop
        await c.get("events").emit(wordFilterCreatedEvent, { filterId });
      }
      for (const filterId of result.updated) {
        // Events go out one at a time, in order.
        // react-doctor-disable-next-line react-doctor/async-await-in-loop
        await c.get("events").emit(wordFilterUpdatedEvent, { filterId });
      }
    }

    return c.json(result, 200);
  },
});
