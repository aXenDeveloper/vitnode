import { core_files } from "@vitnode/api/database/files";
import { core_users } from "@vitnode/api/database/users";
import { commerce_products } from "@vitnode/commerce/database/catalog";
import { camelCase, index, primaryKey } from "drizzle-orm/pg-core";

import type { ListingState, SellerState, TeamRole } from "../api/seller-policy";

export const sellers = camelCase.table.withRLS(
  "marketplace_sellers",
  t => ({
    id: t.serial().primaryKey(),
    ownerId: t
      .integer()
      .unique()
      .references(() => core_users.id, { onDelete: "set null" }),
    name: t.text().notNull(),
    description: t.text().notNull(),
    status: t.text().$type<SellerState>().notNull().default("pending"),
    note: t.text().notNull().default(""),
    revision: t.integer().notNull().default(1),
    createdAt: t.timestamp({ withTimezone: true }).notNull().defaultNow(),
  }),
  t => [index("marketplace_seller_status_idx").on(t.status, t.id)],
);

export const members = camelCase.table.withRLS(
  "marketplace_members",
  t => ({
    sellerId: t
      .integer()
      .notNull()
      .references(() => sellers.id, { onDelete: "cascade" }),
    userId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    role: t.text().$type<TeamRole>().notNull(),
  }),
  t => [
    primaryKey({ columns: [t.sellerId, t.userId] }),
    index("marketplace_members_user_idx").on(t.userId),
  ],
);

export const listings = camelCase.table.withRLS(
  "marketplace_listings",
  t => ({
    id: t.serial().primaryKey(),
    sellerId: t
      .integer()
      .notNull()
      .references(() => sellers.id),
    productId: t
      .integer()
      .unique()
      .references(() => commerce_products.id),
    source: t.text().unique(),
    name: t.text().notNull(),
    description: t.text().notNull(),
    category: t.text().notNull(),
    amount: t.integer().notNull(),
    currency: t.text().notNull().default("PLN"),
    days: t.integer().notNull(),
    status: t.text().$type<ListingState>().notNull().default("pending"),
    note: t.text().notNull().default(""),
    revision: t.integer().notNull().default(1),
    // Only the pending upload. Approved releases belong to Downloads.
    fileId: t
      .integer()
      .unique()
      .references(() => core_files.id),
    fileName: t.text(),
    version: t.text(),
    changelog: t.text(),
    createdAt: t.timestamp({ withTimezone: true }).notNull().defaultNow(),
  }),
  t => [
    index("marketplace_listings_seller_idx").on(t.sellerId, t.id),
    index("marketplace_listings_status_idx").on(t.status, t.id),
  ],
);
