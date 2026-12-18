import type { PgTable } from "drizzle-orm/pg-core";

import { and, getColumns, inArray, sql, type SQL } from "drizzle-orm";

import { forEachSqlBatch } from "@/lib/sql-batches";

import type { ContentId } from "../ids";
import type { ContentDatabase } from "./service";

// All changes in a batch update the same columns. Use each column's
// encoder and an ELSE of that type, including for all-null pages.
export const updateContentRows = async (
  tx: ContentDatabase,
  table: PgTable,
  scope: SQL,
  idKey: "id" | "relatedItemId",
  rows: [ContentId, Record<string, unknown>][],
) => {
  if (!rows.length) return;
  const columns = getColumns(table);
  const column = columns[idKey];
  const keys = Object.keys(rows[0][1]);
  await forEachSqlBatch(rows, 2 * keys.length + 1, page => {
    const ids = page.map(([id]) => id);
    const values: Record<string, unknown> = page.length === 1 ? page[0][1] : {};
    if (page.length > 1)
      for (const key of keys) {
        const field = columns[key];
        const cases = page.map(
          ([id, row]) => sql`when ${id} then ${sql.param(row[key], field)}`,
        );
        values[key] =
          sql`case ${column} ${sql.join(cases, sql` `)} else ${field} end`;
      }
    return tx
      .update(table)
      .set(values)
      .where(and(scope, inArray(column, ids)));
  });
};
