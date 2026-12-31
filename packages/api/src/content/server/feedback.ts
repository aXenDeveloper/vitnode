import type { PgColumn } from "drizzle-orm/pg-core";

import { and, eq, ne, sql } from "drizzle-orm";
import { camelCase, check, index, primaryKey } from "drizzle-orm/pg-core";

import type { ContentFeedback } from "../feedback";
import type { ContentDatabase } from "./service";

import { core_users } from "../../database/users";
import { validateFeedback } from "../feedback";

/** Create an opt-in rating and voting table for a serial-ID content model.
 * Export the returned table from the plugin's database folder for Drizzle.
 * Always authorize the actor and record in the caller before using the adapter.
 */
export const createContentFeedback = (prefix: string, id: () => PgColumn) => {
  const table = camelCase.table.withRLS(
    `${prefix}_feedback`,
    t => ({
      itemId: t.integer().notNull().references(id, { onDelete: "cascade" }),
      userId: t
        .integer()
        .notNull()
        .references(() => core_users.id, { onDelete: "cascade" }),
      kind: t.varchar({ enum: ["rating", "vote"] }).notNull(),
      value: t.integer().notNull(),
    }),
    t => [
      primaryKey({ columns: [t.itemId, t.kind, t.userId] }),
      index().on(t.userId),
      check(
        `${prefix}_feedback_range`,
        sql`
        (${t.kind} = 'rating' AND ${t.value} BETWEEN 1 AND 5)
        OR (${t.kind} = 'vote' AND ${t.value} IN (-1, 1))
      `,
      ),
    ],
  );

  return {
    table,
    /** Public aggregates and only the requesting member's own selections. */
    read: async (
      db: ContentDatabase,
      itemId: number,
      userId: number | null,
    ) => {
      const [summary] = await db
        .select({
          average: sql<
            number | null
          >`round(avg(${table.value}) filter (where ${table.kind} = 'rating'), 1)::float8`,
          ratings: sql<number>`(count(*) filter (where ${table.kind} = 'rating'))::integer`,
          score: sql<number>`coalesce(sum(${table.value}) filter (where ${table.kind} = 'vote'), 0)::integer`,
          rating: sql<
            number | null
          >`max(${table.value}) filter (where ${table.kind} = 'rating' and ${table.userId} = ${userId})`,
          vote: sql<
            number | null
          >`max(${table.value}) filter (where ${table.kind} = 'vote' and ${table.userId} = ${userId})`,
        })
        .from(table)
        .where(eq(table.itemId, itemId));
      if (!summary) throw new Error("Missing feedback aggregate.");
      return summary;
    },
    /** False for idempotent retries. A withdrawn vote leaves no row. */
    save: async (
      db: ContentDatabase,
      itemId: number,
      userId: number,
      input: ContentFeedback,
    ) => {
      validateFeedback(input);
      const { kind, value } = input;
      if (value === null) {
        const rows = await db
          .delete(table)
          .where(
            and(
              eq(table.itemId, itemId),
              eq(table.userId, userId),
              eq(table.kind, kind),
            ),
          )
          .returning({ id: table.itemId });
        return rows.length > 0;
      }
      const rows = await db
        .insert(table)
        .values({ itemId, userId, kind, value })
        .onConflictDoUpdate({
          target: [table.itemId, table.kind, table.userId],
          set: { value },
          setWhere: ne(table.value, value),
        })
        .returning({ id: table.itemId });
      return rows.length > 0;
    },
  };
};
