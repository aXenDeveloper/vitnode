import { and, eq, inArray, sql } from "drizzle-orm";

import type { ContentId } from "../ids";
import type { AnyContentTypeDefinition } from "../types";
import type { ContentDatabase } from "./service";

import { core_content_views } from "../../database/content-views";
import { isWorkerdRuntime } from "../../ws/runtime";
import { contentIdKey } from "../ids";
import { createViewBatcher } from "./view-batch";

const batches = new WeakMap<
  ContentDatabase,
  ReturnType<typeof createViewBatcher>
>();

/** @internal Used after the beacon has passed the per-viewer checks. */
export const recordContentView = async (
  db: ContentDatabase,
  record: { contentTypeId: string; itemId: ContentId },
): Promise<number> => {
  if (isWorkerdRuntime()) return await incrementContentViews(db, record);
  let batch = batches.get(db);
  if (!batch) {
    batch = createViewBatcher();
    batches.set(db, batch);
  }
  const key = JSON.stringify([
    record.contentTypeId,
    contentIdKey(record.itemId),
  ]);
  return await batch(
    key,
    async amount => await addContentViews(db, record, amount),
  );
};

/**
 * Adds one view to a record and answers its new count, in one atomic upsert:
 * concurrent views of the same record never lose an increment. The caller
 * decides whether the view counts. Server-only.
 */
export const incrementContentViews = async (
  db: ContentDatabase,
  { contentTypeId, itemId }: { contentTypeId: string; itemId: ContentId },
): Promise<number> => {
  return await addContentViews(db, { contentTypeId, itemId }, 1);
};

/**
 * @internal Adds `amount` views in one atomic upsert and answers the new count.
 * Server code outside the engine uses {@link incrementContentViews} for a view,
 * and `insertHistoricalViews` for the total of another system.
 */
export const addContentViews = async (
  db: ContentDatabase,
  { contentTypeId, itemId }: { contentTypeId: string; itemId: ContentId },
  amount: number,
): Promise<number> => {
  const now = new Date();
  const [row] = await db
    .insert(core_content_views)
    .values({
      contentTypeId,
      itemId: contentIdKey(itemId),
      count: amount,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [core_content_views.contentTypeId, core_content_views.itemId],
      set: {
        count: sql`${core_content_views.count} + ${amount}`,
        updatedAt: now,
      },
    })
    .returning({ count: core_content_views.count });

  return row?.count ?? amount;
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
