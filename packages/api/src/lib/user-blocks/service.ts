import type { Context } from "hono";

import { and, count, eq, sql } from "drizzle-orm";

import type { EnvVitNode } from "@/middlewares/global.middleware";

import { core_user_blocks } from "@/database/user-blocks";
import { core_users } from "@/database/users";
import { userBlockedEvent, userUnblockedEvent } from "@/events/user-blocks";

import type { UserBlockErrorCode, UserBlockLevel } from "./const";

import { USER_BLOCKS_MAX } from "./const";
import { forgetUserBlocks, isStaffMember } from "./server";

/** Thrown by {@link setUserBlock}; the route turns it into a JSON error. */
export class UserBlockError extends Error {
  constructor(status: 400 | 403 | 404 | 409, code: UserBlockErrorCode) {
    super(code);
    this.name = "UserBlockError";
    this.status = status;
    this.code = code;
  }

  readonly code: UserBlockErrorCode;
  readonly status: 400 | 403 | 404 | 409;
}

/**
 * Makes `userId` ignore or block `blockedUserId`, or changes the level of an
 * existing row. Emits `user.blocked` when something changed. Server-only.
 *
 * @throws {UserBlockError} For the member themself (`cannot_block_self`), a
 * missing member (`not_found`), staff (`cannot_block_staff`) or a full list
 * (`limit_reached`).
 */
export const setUserBlock = async (
  c: Context<EnvVitNode>,
  {
    blockedUserId,
    level,
    userId,
  }: { blockedUserId: number; level: UserBlockLevel; userId: number },
): Promise<{ level: UserBlockLevel }> => {
  if (blockedUserId === userId) {
    throw new UserBlockError(400, "cannot_block_self");
  }

  const [target] = await c
    .get("db")
    .select({ id: core_users.id })
    .from(core_users)
    .where(eq(core_users.id, blockedUserId))
    .limit(1);
  if (!target) throw new UserBlockError(404, "not_found");
  if (await isStaffMember(c, blockedUserId)) {
    throw new UserBlockError(403, "cannot_block_staff");
  }

  const previous = await c.get("db").transaction(async tx => {
    // Two writes of one member must not both pass the limit check.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`user-blocks:${userId}`}))`,
    );

    const [existing] = await tx
      .select({ level: core_user_blocks.level })
      .from(core_user_blocks)
      .where(
        and(
          eq(core_user_blocks.userId, userId),
          eq(core_user_blocks.blockedUserId, blockedUserId),
        ),
      )
      .limit(1);

    if (!existing) {
      const [total] = await tx
        .select({ value: count() })
        .from(core_user_blocks)
        .where(eq(core_user_blocks.userId, userId));
      if ((total?.value ?? 0) >= USER_BLOCKS_MAX) {
        throw new UserBlockError(409, "limit_reached");
      }
    }
    if (existing?.level === level) return existing.level;

    await tx
      .insert(core_user_blocks)
      .values({ blockedUserId, level, userId })
      .onConflictDoUpdate({
        set: { level, updatedAt: new Date() },
        target: [core_user_blocks.userId, core_user_blocks.blockedUserId],
      });

    return existing?.level ?? null;
  });

  if (previous !== level) {
    await forgetUserBlocks(c, userId);
    await c
      .get("events")
      .emit(userBlockedEvent, { blockedUserId, level, userId });
  }

  return { level };
};

/**
 * Removes `userId`'s ignore or block of `blockedUserId`. Idempotent: emits
 * `user.unblocked` only when a row went. Server-only.
 */
export const removeUserBlock = async (
  c: Context<EnvVitNode>,
  { blockedUserId, userId }: { blockedUserId: number; userId: number },
): Promise<{ removed: boolean }> => {
  const [removed] = await c
    .get("db")
    .delete(core_user_blocks)
    .where(
      and(
        eq(core_user_blocks.userId, userId),
        eq(core_user_blocks.blockedUserId, blockedUserId),
      ),
    )
    .returning({ level: core_user_blocks.level });
  if (!removed) return { removed: false };

  await forgetUserBlocks(c, userId);
  await c
    .get("events")
    .emit(userUnblockedEvent, { blockedUserId, level: removed.level, userId });

  return { removed: true };
};
