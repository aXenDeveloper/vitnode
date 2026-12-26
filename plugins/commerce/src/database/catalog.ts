import { camelCase } from "drizzle-orm/pg-core";

import type { Product } from "../schemas";

import { commerce_store } from "./store";
export const commerce_products = camelCase.table.withRLS(
  "commerce_products",
  t => ({
    id: t.serial().primaryKey(),
    marketplaceSellerId: t.integer(),
    storeId: t
      .integer()
      .notNull()
      .default(1)
      .references(() => commerce_store.id),
    name: t.text().notNull(),
    category: t.text().notNull(),
    source: t.text().notNull().unique(),
    status: t.text().$type<Product["status"]>().notNull(),
    variants: t.jsonb().$type<Product["variants"]>().notNull(),
    revision: t.integer().notNull(),
    currency: t.text().notNull(),
  }),
);
export const commerce_prices = camelCase.table.withRLS(
  "commerce_prices",
  t => ({
    id: t.serial().primaryKey(),
    productId: t
      .integer()
      .notNull()
      .references(() => commerce_products.id),
    revision: t.integer().notNull(),
    channel: t.text().notNull(),
    variant: t.text().notNull(),
    amount: t.integer().notNull(),
    currency: t.text().notNull(),
    startsAt: t.timestamp({ withTimezone: true }).notNull(),
    endsAt: t.timestamp({ withTimezone: true }),
  }),
);
