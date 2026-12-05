import { and, eq, inArray, sql } from "drizzle-orm";

import type { ContentId } from "../ids";
import type { AnyContentTypeDefinition } from "../types";
import type { ContentDatabase } from "./service";

import { core_content_views } from "../../database/content-views";
import { contentIdKey } from "../ids";

/**
 * Adds one view to a record and answers its new count, in one atomic upsert:
 * concurrent views of the same record never lose an increment. The caller
 * decides whether the view counts. Server-only.
 */
export const incrementContentViews = async (
  db: ContentDatabase,
  { contentTypeId, itemId }: { contentTypeId: string; itemId: ContentId },
): Promise<number> => {
  const now = new Date();
  const [row] = await db
    .insert(core_content_views)
    .values({
      contentTypeId,
      itemId: contentIdKey(itemId),
      count: 1,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [core_content_views.contentTypeId, core_content_views.itemId],
      set: {
        count: sql`${core_content_views.count} + 1`,
        updatedAt: now,
      },
    })
    .returning({ count: core_content_views.count });

  return row?.count ?? 1;
};

/**
 * View counts of records of one content type, keyed by canonical id key. A
 * record nobody opened yet is missing from the map. Server-only.
 */
export const readContentViewCounts = async (
  db: ContentDatabase,
  {
    contentTypeId,
    itemIds,
  }: { contentTypeId: string; itemIds: readonly ContentId[] },
): Promise<Map<string, number>> => {
  if (itemIds.length === 0) return new Map();

  const rows = await db
    .select({
      count: core_content_views.count,
      itemId: core_content_views.itemId,
    })
    .from(core_content_views)
    .where(
      and(
        eq(core_content_views.contentTypeId, contentTypeId),
        inArray(core_content_views.itemId, [
          ...new Set(itemIds.map(id => contentIdKey(id))),
        ]),
      ),
    );

  return new Map(rows.map(row => [row.itemId, row.count]));
};

/**
 * Removes the view count of a deleted record, inside the deleting
 * transaction. A no-op for a type without `views`. Server-only.
 */
export const deleteContentViews = async (
  tx: ContentDatabase,
  definition: AnyContentTypeDefinition,
  itemId: ContentId,
): Promise<void> => {
  if (!definition.views.enabled) return;

  await tx
    .delete(core_content_views)
    .where(
      and(
        eq(core_content_views.contentTypeId, definition.id),
        eq(core_content_views.itemId, contentIdKey(itemId)),
      ),
    );
};
