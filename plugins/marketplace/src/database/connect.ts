import { camelCase, unique } from "drizzle-orm/pg-core";

import { sellers } from "./sellers";

/** One server-created account per seller. Keep the creation key across provider timeouts. */
export const connectAccounts = camelCase.table.withRLS(
  "marketplace_connect",
  t => ({
    sellerId: t
      .integer()
      .primaryKey()
      .references(() => sellers.id),
    providerId: t.text().notNull(),
    creationKey: t.uuid().defaultRandom().unique().notNull(),
    accountId: t.text(),
    chargesEnabled: t.boolean().notNull().default(false),
    payoutsEnabled: t.boolean().notNull().default(false),
    detailsSubmitted: t.boolean().notNull().default(false),
    transfersActive: t.boolean().notNull().default(false),
    checkedAt: t.timestamp({ withTimezone: true }),
  }),
  t => [unique().on(t.providerId, t.accountId)],
);
