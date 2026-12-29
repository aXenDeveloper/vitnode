import { sql } from "drizzle-orm";
import { camelCase, index, primaryKey } from "drizzle-orm/pg-core";

import type { NotificationEmailMode } from "../lib/notifications/types";

import { CONTENT_ID_KEY_LENGTH } from "../content/const";
import { NOTIFICATION_EMAIL_MODES } from "../lib/notifications/types";
import { core_users } from "./users";

/**
 * A member's follow of one Content Engine record (a forum topic, an article).
 * One row per member and record, ever: unfollowing keeps the row with
 * `unfollowedAt` set, so a later reply does not silently follow again.
 * `itemId` is the canonical id key, so slug changes and localized pages share
 * one follow. Rows of a deleted record go in the deleting transaction.
 */
export const core_content_follows = camelCase.table.withRLS(
  "core_content_follows",
  t => ({
    userId: t
      .integer()
      .references(() => core_users.id, { onDelete: "cascade" })
      .notNull(),
    contentTypeId: t.varchar({ length: 100 }).notNull(),
    itemId: t.varchar({ length: CONTENT_ID_KEY_LENGTH }).notNull(),
    inApp: t.boolean().notNull(),
    email: t
      .varchar({ enum: NOTIFICATION_EMAIL_MODES, length: 20 })
      .$type<NotificationEmailMode>()
      .notNull(),
    /** Hidden from the record's public followers list; still counted. */
    anonymous: t.boolean().notNull().default(false),
    /** Start of the current follow period: a delivery-only change keeps it. */
    followedAt: t.timestamp().notNull().defaultNow(),
    /**
     * Only activity from here on is delivered, when that is later than
     * `followedAt`: a follow imported with its original date must not announce
     * what happened before the import. `NULL` for every other follow.
     */
    deliverFrom: t.timestamp(),
    /** Set while the member has opted out. */
    unfollowedAt: t.timestamp(),
    updatedAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [
    primaryKey({ columns: [t.userId, t.contentTypeId, t.itemId] }),
    index("core_content_follows_active_idx")
      .on(t.contentTypeId, t.itemId, t.userId)
      .where(sql`"unfollowedAt" IS NULL`),
  ],
);
