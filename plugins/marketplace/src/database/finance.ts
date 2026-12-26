import { core_users } from "@vitnode/api/database/users";
import { commerce_orders } from "@vitnode/commerce/database/orders";
import { sql } from "drizzle-orm";
import {
  camelCase,
  check,
  index,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import { sellers } from "./sellers";

export const commissions = camelCase.table.withRLS(
  "marketplace_commissions",
  t => ({
    id: t.serial().primaryKey(),
    sellerId: t.integer().references(() => sellers.id),
    bps: t.integer().notNull(),
  }),
  t => [
    unique().on(t.sellerId).nullsNotDistinct(),
    check("marketplace_fee_range", sql`${t.bps} between 0 and 10000`),
  ],
);

/** Order terms stay immutable even if a seller changes their account or fees. */
export const splits = camelCase.table.withRLS(
  "marketplace_splits",
  t => ({
    orderId: t
      .uuid()
      .primaryKey()
      .references(() => commerce_orders.id),
    sellerId: t
      .integer()
      .notNull()
      .references(() => sellers.id),
    bps: t.integer().notNull(),
    fee: t.integer().notNull(),
    providerId: t.text(),
    accountId: t.text(),
  }),
  t => [
    index("marketplace_splits_seller_idx").on(t.sellerId),
    check(
      "marketplace_split_range",
      sql`${t.bps} between 0 and 10000 and ${t.fee} >= 0`,
    ),
  ],
);

/** Only simulated/manual balances are payable here. Connect already routed the sale. */
export const payouts = camelCase.table.withRLS(
  "marketplace_payouts",
  t => ({
    id: t.serial().primaryKey(),
    sellerId: t
      .integer()
      .notNull()
      .references(() => sellers.id),
    requestedBy: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
    key: t.uuid().notNull(),
    currency: t.text().notNull(),
    amount: t.integer().notNull(),
    status: t
      .text()
      .$type<"requested" | "paid" | "rejected">()
      .notNull()
      .default("requested"),
    reference: t.text().notNull().default(""),
    createdAt: t.timestamp({ withTimezone: true }).defaultNow().notNull(),
    processedAt: t.timestamp({ withTimezone: true }),
  }),
  t => [
    unique().on(t.sellerId, t.key),
    uniqueIndex("marketplace_paid_reference_unique")
      .on(t.reference)
      .where(sql`${t.status}='paid'`),
    check("marketplace_positive_payout", sql`${t.amount}>0`),
  ],
);
export const disputes = camelCase.table.withRLS("marketplace_disputes", t => ({
  id: t.serial().primaryKey(),
  orderId: t
    .uuid()
    .unique()
    .notNull()
    .references(() => splits.orderId),
  status: t.text().$type<"open" | "resolved">().notNull().default("open"),
  reason: t.text().notNull(),
  reply: t.text().notNull().default(""),
  resolution: t.text().notNull().default(""),
  createdAt: t.timestamp({ withTimezone: true }).defaultNow().notNull(),
  resolvedAt: t.timestamp({ withTimezone: true }),
}));
