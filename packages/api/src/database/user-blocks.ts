import { camelCase, index, primaryKey } from "drizzle-orm/pg-core";

import type { UserBlockLevel } from "../lib/user-blocks/const";

import { USER_BLOCK_LEVELS } from "../lib/user-blocks/const";
import { core_users } from "./users";

/**
 * A member (`userId`) ignoring or blocking another (`blockedUserId`). One row
 * per pair; changing the level updates it. Private: only `userId` ever reads
 * their own rows, and the blocked member is never told.
 */
export const core_user_blocks = camelCase.table.withRLS(
  "core_user_blocks",
  t => ({
    userId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    blockedUserId: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    level: t
      .varchar({ enum: USER_BLOCK_LEVELS, length: 8 })
      .$type<UserBlockLevel>()
      .notNull(),
    createdAt: t.timestamp().notNull().defaultNow(),
    updatedAt: t
      .timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  }),
  t => [
    primaryKey({ columns: [t.userId, t.blockedUserId] }),
    index("core_user_blocks_blocked_idx").on(t.blockedUserId, t.level),
  ],
);
