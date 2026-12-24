import type { PgColumn } from "drizzle-orm/pg-core";

import { core_user_blocks } from "@vitnode/api/database/user-blocks";
import { core_user_follows } from "@vitnode/api/database/user-follows";
import { core_users, core_users_secondary_roles } from "@vitnode/api/database/users";
import { and, eq, inArray, isNull, or, type SQL, sql } from "drizzle-orm";

import type { ChatsPreferences } from "@/contract/settings";

import type { Db } from "./viewer";

/** How one member stands to the others they meet in chats. */
export interface Relations {
  /** Blocked by either side: neither sees the other. Never tell the client which side. */
  blocked: ReadonlySet<number>;
  /** Members the viewer ignores: shown collapsed, never alerting. */
  ignored: ReadonlySet<number>;
  /** Members who ignore the viewer: they never learn of it, but get no typing or receipts from it. */
  ignoredBy: ReadonlySet<number>;
}

/** Every block and ignore between `userId` and anyone, both directions, read live in one query. */
export const loadRelations = async (
  db: Db,
  userId: number,
): Promise<Relations> => {
  const rows = await db
    .select({
      level: core_user_blocks.level,
      other: core_user_blocks.blockedUserId,
      owner: core_user_blocks.userId,
    })
    .from(core_user_blocks)
    .where(
      or(
        eq(core_user_blocks.userId, userId),
        eq(core_user_blocks.blockedUserId, userId),
      ),
    );
  const blocked = new Set<number>();
  const ignored = new Set<number>();
  const ignoredBy = new Set<number>();
  for (const row of rows) {
    const mine = row.owner === userId;
    const other = mine ? row.other : row.owner;
    if (row.level === "block") blocked.add(other);
    else (mine ? ignored : ignoredBy).add(other);
  }

  return { blocked, ignored, ignoredBy };
};

/** `true` when `authorId` and `viewerId` have no block between them, for a `where`. Deleted authors pass. */
export const notBlockedPair = (
  authorId: PgColumn,
  viewerId: number,
): SQL =>
  sql`not exists (select 1 from ${core_user_blocks} where ${core_user_blocks.level} = 'block' and ((${core_user_blocks.userId} = ${viewerId} and ${core_user_blocks.blockedUserId} = ${authorId}) or (${core_user_blocks.userId} = ${authorId} and ${core_user_blocks.blockedUserId} = ${viewerId})))`;

/**
 * Keeps blocks between two members from changing until the transaction ends.
 * Core's writer takes the same lock, so a block that returned to the member is
 * always seen by a message sent after it.
 */
export const holdBlocksBetween = async (
  tx: Db,
  first: number,
  second: number,
): Promise<void> => {
  for (const id of [first, second].sort((a, b) => a - b)) {
    await tx.execute(
      sql`select pg_advisory_xact_lock_shared(hashtext(${`user-blocks:${id}`}))`,
    );
  }
};

/** Whether `memberId`'s "Who can message me" includes `senderId`. */
export const isInAudience = async (
  db: Db,
  {
    memberId,
    preferences,
    senderId,
  }: {
    memberId: number;
    preferences: Pick<ChatsPreferences, "audience" | "audienceRoleIds">;
    senderId: number;
  },
): Promise<boolean> => {
  if (preferences.audience === "members") return true;
  if (preferences.audience === "nobody") return false;
  if (preferences.audience === "roles") {
    if (preferences.audienceRoleIds.length === 0) return false;
    const [row] = await db
      .select({ id: core_users.id })
      .from(core_users)
      .leftJoin(
        core_users_secondary_roles,
        eq(core_users_secondary_roles.userId, core_users.id),
      )
      .where(
        and(
          eq(core_users.id, senderId),
          or(
            inArray(core_users.roleId, preferences.audienceRoleIds),
            inArray(
              core_users_secondary_roles.roleId,
              preferences.audienceRoleIds,
            ),
          ),
        ),
      )
      .limit(1);

    return row !== undefined;
  }

  const rows = await db
    .select({ follower: core_user_follows.followerId })
    .from(core_user_follows)
    .where(
      and(
        isNull(core_user_follows.unfollowedAt),
        or(
          and(
            eq(core_user_follows.followerId, memberId),
            eq(core_user_follows.followingId, senderId),
          ),
          and(
            eq(core_user_follows.followerId, senderId),
            eq(core_user_follows.followingId, memberId),
          ),
        ),
      ),
    );
  const followers = new Set(rows.map(row => row.follower));

  return (
    followers.has(memberId) &&
    (preferences.audience === "following" || followers.has(senderId))
  );
};
