import type { SQLWrapper } from "drizzle-orm";
import type { Context } from "hono";

import { and, eq, inArray, notExists, sql } from "drizzle-orm";
import { z } from "zod";

import { defineCacheEntry } from "@/builders";
import { core_user_blocks } from "@/database/user-blocks";
import { isStaff } from "@/lib/check-staff-permission";
import { STAFF_TYPES } from "@/lib/staff-permission-cache";

/**
 * The members one member ignores or blocks: `ignored` holds every one of
 * them, `blocked` the ones at level `block`. At most `USER_BLOCKS_MAX`
 * ids each. Dropped by {@link forgetUserBlocks} on every change.
 */
export const userBlocksCache = defineCacheEntry({
  name: "users.blocks",
  version: 1,
  key: (userId: number) => [userId],
  schema: z.object({
    blocked: z.array(z.number().int()),
    ignored: z.array(z.number().int()),
  }),
  ttlSeconds: 300,
});

export interface UserBlockIds {
  /** Members at level `block`; a subset of `ignored`. */
  blocked: number[];
  /** Every member ignored or blocked. */
  ignored: number[];
}

/** The ids `userId` ignores or blocks, cached for five minutes. Server-only. */
export const loadUserBlockIds = async (
  c: Context,
  userId: number,
): Promise<UserBlockIds> =>
  await c
    .get("cache")
    .entry(userBlocksCache, userId)
    .remember(async () => {
      const rows = await c
        .get("db")
        .select({
          blockedUserId: core_user_blocks.blockedUserId,
          level: core_user_blocks.level,
        })
        .from(core_user_blocks)
        .where(eq(core_user_blocks.userId, userId))
        .orderBy(core_user_blocks.blockedUserId);

      return {
        blocked: rows
          .filter(row => row.level === "block")
          .map(row => row.blockedUserId),
        ignored: rows.map(row => row.blockedUserId),
      };
    });

/** Drops the member's cached lists. Server-only. */
export const forgetUserBlocks = async (
  c: Context,
  userId: number,
): Promise<void> => {
  await c.get("cache").entry(userBlocksCache, userId).delete();
};

/**
 * Whether the user is staff - an admin or a moderator, whatever their
 * permissions. Staff can't be ignored or blocked, and what they cause always
 * reaches members. Server-only.
 */
export const isStaffMember = async (
  c: Context,
  userId: number,
): Promise<boolean> => {
  const flags = await Promise.all(
    STAFF_TYPES.map(async type => await isStaff(c, { type, userId })),
  );

  return flags.some(Boolean);
};

/**
 * `recipients` without the members who ignore or block `actorId`. Staff
 * actors pass through untouched. One query, whatever the number of
 * recipients. Server-only.
 *
 * @example
 * ```ts
 * const recipients = await filterRecipientsForActor(c, {
 *   actorId: comment.authorId,
 *   recipients: followerIds,
 * });
 * ```
 */
export const filterRecipientsForActor = async (
  c: Context,
  { actorId, recipients }: { actorId: number; recipients: readonly number[] },
): Promise<number[]> => {
  if (recipients.length === 0) return [];
  if (await isStaffMember(c, actorId)) return [...recipients];

  const rows = await c
    .get("db")
    .select({ userId: core_user_blocks.userId })
    .from(core_user_blocks)
    .where(
      and(
        eq(core_user_blocks.blockedUserId, actorId),
        inArray(core_user_blocks.userId, [...new Set(recipients)]),
      ),
    );
  const shutOut = new Set(rows.map(row => row.userId));

  return recipients.filter(userId => !shutOut.has(userId));
};

/**
 * A `where` condition for a query over members: keeps those who have not
 * blocked `viewerId` (level `block`). For lists that offer members to the
 * viewer, like the mention suggestions. Server-only.
 */
export const notBlockedByCondition = (memberId: SQLWrapper, viewerId: number) =>
  notExists(
    sql`(select 1 from ${core_user_blocks} where ${core_user_blocks.userId} = ${memberId} and ${core_user_blocks.blockedUserId} = ${viewerId} and ${core_user_blocks.level} = 'block')`,
  );

/**
 * Whether `memberId` has blocked `viewerId` (level `block`), so the viewer
 * can't open the member's profile. Staff viewers are never shut out. Reads
 * the member's cached lists. Server-only.
 */
export const isBlockedByMember = async (
  c: Context,
  { memberId, viewerId }: { memberId: number; viewerId: number },
): Promise<boolean> => {
  if (memberId === viewerId) return false;
  const { blocked } = await loadUserBlockIds(c, memberId);
  if (!blocked.includes(viewerId)) return false;

  return !(await isStaffMember(c, viewerId));
};
