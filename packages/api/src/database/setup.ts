import { camelCase } from "drizzle-orm/pg-core";

/**
 * What `vitnode setup` has written to this site. A record stays when the thing
 * itself is renamed, moved or deleted, so a later run leaves it that way.
 */
export const core_setup_records = camelCase.table.withRLS(
  "core_setup_records",
  t => ({
    /** Hash of the plugin and what identifies the item in the setup file. */
    key: t.varchar({ length: 64 }).primaryKey(),
    /** The record's id in its own table. */
    targetId: t.integer().notNull(),
    createdAt: t.timestamp().notNull().defaultNow(),
  }),
);
