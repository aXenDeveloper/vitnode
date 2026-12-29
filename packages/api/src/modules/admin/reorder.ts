import type { PgColumn } from "drizzle-orm/pg-core";

import { z } from "@hono/zod-openapi";
import { sql } from "drizzle-orm";

import { jsonBody } from "@/modules/openapi";

export const reorderRequest = {
  body: jsonBody(z.object({ ids: z.array(z.number().int()).min(1) })),
};

// Removing a matched ID makes a duplicate fail the same check as an unknown ID.
export const hasExactIds = (current: { id: number }[], ids: number[]) => {
  const known = new Set(current.map(row => row.id));
  return ids.length === known.size && ids.every(id => known.delete(id));
};

export const positionById = (column: PgColumn, ids: number[]) => {
  const positions = sql.join(
    ids.map((id, position) => sql`when ${id} then ${position}::integer`),
    sql` `,
  );
  return sql`case ${column} ${positions} end`;
};
