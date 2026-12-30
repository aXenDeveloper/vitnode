import { and, type SQL, sql } from "drizzle-orm";

/** `and` for a condition that always exists, so it can be passed on as one. */
export const allOf = (...conditions: (SQL | undefined)[]): SQL =>
  and(...conditions) ?? sql`true`;
