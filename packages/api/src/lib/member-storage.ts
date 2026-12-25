import type { Context } from "hono";

import { eq, sql } from "drizzle-orm";

import type { EnvVitNode } from "@/middlewares/global.middleware";

import { core_files } from "@/database/files";

const storedBytesOf = async (
  db: Pick<Context<EnvVitNode>["var"]["db"], "select">,
  userId: number,
): Promise<number> => {
  const [row] = await db
    .select({
      total: sql<number>`coalesce(sum(${core_files.size}), 0)`.mapWith(Number),
    })
    .from(core_files)
    .where(eq(core_files.userId, userId));

  return row?.total ?? 0;
};

/**
 * Whether the file just stored still fits. Uploads run side by side - an
 * editor sends every pasted file at once - and each may have fitted alone, so
 * they are settled one at a time per member. A file that doesn't fit stops
 * counting at once, for the caller to delete. The lock is not held while the
 * storage works: that would keep a database connection for as long.
 */
const keepsWithinLimit = async (
  c: Context<EnvVitNode>,
  { fileId, limit, userId }: { fileId: number; limit: number; userId: number },
): Promise<boolean> =>
  await c.get("db").transaction(async tx => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`member-storage:${userId}`}))`,
    );
    if ((await storedBytesOf(tx, userId)) <= limit) return true;
    await tx
      .update(core_files)
      .set({ size: 0 })
      .where(eq(core_files.id, fileId));

    return false;
  });

/**
 * Stores a member's file unless everything they own in `core_files` would then
 * take more than `limit` bytes (`EditorUploadPolicy.maxTotalBytes`, `null` for
 * no limit). Returns `null` when it doesn't fit; nothing is kept then.
 * Server-only.
 */
export const storeWithinLimit = async <T extends { id: number }>(
  c: Context<EnvVitNode>,
  {
    limit,
    size,
    store,
    userId,
  }: {
    limit: null | number;
    /** Bytes of the file about to be stored. */
    size: number;
    store: () => Promise<T>;
    userId: number;
  },
): Promise<null | T> => {
  if (limit === null) return await store();
  if ((await storedBytesOf(c.get("db"), userId)) + size > limit) return null;

  const stored = await store();
  if (await keepsWithinLimit(c, { fileId: stored.id, limit, userId })) {
    return stored;
  }
  await c.get("storage").deleteFile(stored.id, { ownerId: userId });

  return null;
};
