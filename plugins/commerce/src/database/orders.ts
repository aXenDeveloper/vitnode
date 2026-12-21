import { core_users } from "@vitnode/api/database/users";
import { camelCase, unique } from "drizzle-orm/pg-core";

import type { Quote } from "../schemas";
export const commerce_customers = camelCase.table.withRLS(
  "commerce_customers",
  t => ({
    id: t.serial().primaryKey(),
    userId: t
      .integer()
      .unique()
      .references(() => core_users.id, { onDelete: "set null" }),
  }),
);
export const commerce_orders = camelCase.table.withRLS(
  "commerce_orders",
  t => ({
    id: t.uuid().primaryKey().defaultRandom(),
    customerId: t
      .integer()
      .notNull()
      .references(() => commerce_customers.id),
    key: t.uuid().notNull(),
    item: t.jsonb().$type<Quote>().notNull(),
    state: t.text().$type<"free" | "paid" | "waiting">().notNull(),
    reason: t.text(),
    createdAt: t.timestamp({ withTimezone: true }).notNull().defaultNow(),
  }),
  t => [unique().on(t.customerId, t.key)],
);
