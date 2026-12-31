import { and, count, desc, eq, inArray, sql } from "drizzle-orm";

import type { ContentId } from "../ids";
import type { AnyContentTypeDefinition } from "../types";
import type { ContentDatabase } from "./service";

import { core_content_bookmarks } from "../../database/content-bookmarks";
import { contentIdKey } from "../ids";

/** One member's bookmark of one record. */
export interface ContentBookmarkKey {
  contentTypeId: string;
  itemId: ContentId;
  userId: number;
}

/**
 * The position of one bookmark in its member's list: newest first, then by
 * type and id, so equal timestamps still have one order. `createdAt` is the
 * timestamp as Postgres prints it, microseconds kept.
 */
export interface ContentBookmarkPosition {
  contentTypeId: string;
  createdAt: string;
  itemId: string;
}

/** One stored bookmark, as the list reads it. */
export interface ContentBookmarkRow extends ContentBookmarkPosition {
  savedAt: Date;
}

const t = core_content_bookmarks;

const whereKey = ({ contentTypeId, itemId, userId }: ContentBookmarkKey) =>
  and(
    eq(t.userId, userId),
    eq(t.contentTypeId, contentTypeId),
    eq(t.itemId, contentIdKey(itemId)),
  );

/**
 * Saves a bookmark, or keeps the one already there: a repeated save keeps the
 * first `createdAt`. One statement per step, so concurrent saves of the same
 * key serialize on its primary key and both answer the stored time.
 * `created` is `true` only for the call that inserted the row. Server-only.
 */
export const saveContentBookmark = async (
  db: ContentDatabase,
  key: ContentBookmarkKey,
): Promise<{ created: boolean; savedAt: Date }> => {
  // A concurrent delete can remove the row between the two statements; the
  // next round inserts it again. Two rounds settle every real interleaving.
  for (let round = 0; round < 3; round++) {
    const [inserted] = await db
      .insert(t)
      .values({
        contentTypeId: key.contentTypeId,
        itemId: contentIdKey(key.itemId),
        userId: key.userId,
      })
      .onConflictDoNothing()
      .returning({ createdAt: t.createdAt });
    if (inserted) return { created: true, savedAt: inserted.createdAt };

    const [existing] = await db
      .select({ createdAt: t.createdAt })
      .from(t)
      .where(whereKey(key))
      .limit(1);
    if (existing) return { created: false, savedAt: existing.createdAt };
  }

  throw new Error("The bookmark kept disappearing while it was saved.");
};

/**
 * Removes the member's bookmark. Idempotent; `true` when a row went. Never
 * reads the record, so a member who lost access still removes their own.
 * Server-only.
 */
export const removeContentBookmark = async (
  db: ContentDatabase,
  key: ContentBookmarkKey,
): Promise<boolean> => {
  const removed = await db
    .delete(t)
    .where(whereKey(key))
    .returning({ userId: t.userId });

  return removed.length > 0;
};

/** How many bookmarks a member has, of every type. Server-only. */
export const countMemberBookmarks = async (
  db: ContentDatabase,
  userId: number,
): Promise<number> => {
  const [row] = await db
    .select({ total: count() })
    .from(t)
    .where(eq(t.userId, userId));

  return row?.total ?? 0;
};

/**
 * Which of `itemIds` (one content type) the member saved, as id key to save
 * time. One indexed read, whatever the number of ids. Server-only.
 */
export const readContentBookmarks = async (
  db: ContentDatabase,
  {
    contentTypeId,
    itemIds,
    userId,
  }: { contentTypeId: string; itemIds: readonly ContentId[]; userId: number },
): Promise<Map<string, Date>> => {
  if (itemIds.length === 0) return new Map();
  const rows = await db
    .select({ createdAt: t.createdAt, itemId: t.itemId })
    .from(t)
    .where(
      and(
        eq(t.userId, userId),
        eq(t.contentTypeId, contentTypeId),
        inArray(t.itemId, [...new Set(itemIds.map(contentIdKey))]),
      ),
    );

  return new Map(rows.map(row => [row.itemId, row.createdAt]));
};

/**
 * One slice of the member's bookmarks after `after` (exclusive), newest
 * first, ordered by the complete `(createdAt, contentTypeId, itemId)` tuple
 * so ties never repeat or skip a row. `contentTypeIds` keeps only those
 * types; an empty list reads nothing. Server-only.
 */
export const listContentBookmarkRows = async (
  db: ContentDatabase,
  {
    after,
    contentTypeIds,
    limit,
    userId,
  }: {
    after: ContentBookmarkPosition | null;
    contentTypeIds: readonly string[];
    limit: number;
    userId: number;
  },
): Promise<ContentBookmarkRow[]> => {
  if (contentTypeIds.length === 0 || limit <= 0) return [];

  const rows = await db
    .select({
      contentTypeId: t.contentTypeId,
      createdAt: sql<string>`${t.createdAt}::text`,
      itemId: t.itemId,
      savedAt: t.createdAt,
    })
    .from(t)
    .where(
      and(
        eq(t.userId, userId),
        inArray(t.contentTypeId, [...contentTypeIds]),
        after
          ? sql`(${t.createdAt}, ${t.contentTypeId}, ${t.itemId}) < (${after.createdAt}::timestamp, ${after.contentTypeId}, ${after.itemId})`
          : undefined,
      ),
    )
    .orderBy(desc(t.createdAt), desc(t.contentTypeId), desc(t.itemId))
    .limit(limit);

  return rows;
};

/** Every bookmark of a member, newest first, for their own data export. Server-only. */
export const listAllMemberBookmarks = async (
  db: ContentDatabase,
  userId: number,
): Promise<{ contentTypeId: string; itemId: string; savedAt: Date }[]> =>
  await db
    .select({
      contentTypeId: t.contentTypeId,
      itemId: t.itemId,
      savedAt: t.createdAt,
    })
    .from(t)
    .where(eq(t.userId, userId))
    .orderBy(desc(t.createdAt), desc(t.contentTypeId), desc(t.itemId));

/**
 * Removes every bookmark of a hard-deleted record, inside the deleting
 * transaction. A no-op for a type without `bookmarks`. Hiding, trashing and
 * unpublishing keep the rows: the list simply stops showing the record until
 * it is readable again. Server-only.
 */
export const deleteContentBookmarks = async (
  tx: ContentDatabase,
  definition: AnyContentTypeDefinition,
  itemId: ContentId,
): Promise<void> => {
  if (!definition.bookmarks.enabled) return;

  await tx
    .delete(t)
    .where(
      and(
        eq(t.contentTypeId, definition.id),
        eq(t.itemId, contentIdKey(itemId)),
      ),
    );
};
