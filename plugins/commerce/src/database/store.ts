import { camelCase } from "drizzle-orm/pg-core";
export const commerce_store = camelCase.table.withRLS("commerce_store", t => ({
  id: t.integer().primaryKey(),
  seller: t.text().notNull().default("owner"),
  channel: t.text().notNull().default("direct"),
  name: t.text().notNull(),
  currency: t.text().notNull(),
  timezone: t.text().notNull(),
  enabled: t.boolean().notNull().default(false),
}));
