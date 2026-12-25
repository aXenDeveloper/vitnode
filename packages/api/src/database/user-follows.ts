import { sql } from "drizzle-orm";
import { camelCase, index, primaryKey } from "drizzle-orm/pg-core";

import type { NotificationEmailMode } from "../lib/notifications/types";

import { NOTIFICATION_EMAIL_MODES } from "../lib/notifications/types";
import { core_users } from "./users";

/**
 * A member's follow of another member. One row per pair, ever: unfollowing
 * keeps the row with `unfollowedAt` set, like `core_content_follows`, so the
 * delivery choice survives an unfollow and a refollow. `core_users`
 * `followersCount` / `followingCount` count the active rows and change in the
 * same transaction as the row.
 */
export const core_user_follows = camelCase.table.withRLS(
  "core_user_follows",
  t => ({
    followerId: t
      .integer()
      .references(() => core_users.id, { onDelete: "cascade" })
      .notNull(),
    followingId: t
      .integer()
      .references(() => core_users.id, { onDelete: "cascade" })
      .notNull(),
    inApp: t.boolean().notNull(),
    email: t
      .varchar({ enum: NOTIFICATION_EMAIL_MODES, length: 20 })
      .$type<NotificationEmailMode>()
      .notNull(),
    /** Hidden from public follower and following lists; still counted. */
    anonymous: t.boolean().notNull().default(false),
    /** Start of the current follow period: a delivery-only change keeps it. */
    followedAt: t.timestamp().notNull().defaultNow(),
    /**
     * Only activity from here on is delivered, when that is later than
     * `followedAt`: a follow imported with its original date must not announce
     * what happened before the import. `NULL` for every other follow.
     */
    deliverFrom: t.timestamp(),
    /** Set while the member has unfollowed. */
    unfollowedAt: t.timestamp(),
    updatedAt: t.timestamp().notNull().defaultNow(),
  }),
  t => [
    primaryKey({ columns: [t.followerId, t.followingId] }),
    index("core_user_follows_following_active_idx")
      .on(t.followingId, t.followerId)
      .where(sql`"unfollowedAt" IS NULL`),
    index("core_user_follows_follower_active_idx")
      .on(t.followerId, t.followedAt)
      .where(sql`"unfollowedAt" IS NULL`),
  ],
);
