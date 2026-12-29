import { and, eq, inArray, sql } from "drizzle-orm";

import type { ContentId } from "../ids";
import type { AnyContentTypeDefinition } from "../types";
import type { ContentDatabase } from "./service";

import { core_analytics_content_views } from "../../database/analytics";
import { core_content_views } from "../../database/content-views";
import { analyticsDayOf } from "../../lib/analytics/range";
import { isWorkerdRuntime } from "../../ws/runtime";
import { contentIdKey } from "../ids";
import { createViewBatcher } from "./view-batch";

const batches = new WeakMap<
  ContentDatabase,
  ReturnType<typeof createViewBatcher>
>();

export interface ContentViewOptions {
  /**
   * Whether the view also counts towards its UTC day in Advanced Analytics.
   * Pass `c.get("core").analytics.collect`. Defaults to `true`.
   */
  collect?: boolean;
  /** When the view was accepted. Defaults to now. */
  now?: Date;
}

interface ContentViewRecord {
  contentTypeId: string;
  itemId: ContentId;
}

/** @internal Used after the beacon has passed the per-viewer checks. */
export const recordContentView = async (
  db: ContentDatabase,
  record: ContentViewRecord,
  options: ContentViewOptions = {},
): Promise<number> => {
  const day = viewDayOf(options);
  if (isWorkerdRuntime()) return await addContentViews(db, record, 1, day);
  let batch = batches.get(db);
  if (!batch) {
    batch = createViewBatcher();
    batches.set(db, batch);
  }
  // With the day in the key, a batch never carries a view over midnight.
  const key = JSON.stringify([
    record.contentTypeId,
    contentIdKey(record.itemId),
    day,
  ]);
  return await batch(
    key,
    async amount => await addContentViews(db, record, amount, day),
  );
};

/**
 * Adds one view to a record and answers its new count, in one atomic upsert:
 * concurrent views of the same record never lose an increment. The caller
 * decides whether the view counts. Server-only.
 */
export const incrementContentViews = async (
  db: ContentDatabase,
  { contentTypeId, itemId }: ContentViewRecord,
  options: ContentViewOptions = {},
): Promise<number> =>
  await addContentViews(db, { contentTypeId, itemId }, 1, viewDayOf(options));

const viewDayOf = ({
  collect = true,
  now = new Date(),
}: ContentViewOptions): null | string => (collect ? analyticsDayOf(now) : null);

/**
 * @internal Adds `amount` views in one atomic statement and answers the new
 * count. With a `day` it also adds them to that UTC day in Advanced Analytics;
 * `null` leaves every day alone. Server code outside the engine uses
 * {@link incrementContentViews} for a view, and `insertHistoricalViews` for the
 * total of another system.
 */
export const addContentViews = async (
  db: ContentDatabase,
  { contentTypeId, itemId }: ContentViewRecord,
  amount: number,
  day: null | string,
): Promise<number> => {
  const now = new Date();
  const record = { contentTypeId, itemId: contentIdKey(itemId) };
  const writer =
    day === null
      ? db
      : db.with(
          db.$with("dated").as(
            db
              .insert(core_analytics_content_views)
              .values({ ...record, count: amount, day })
              .onConflictDoUpdate({
                target: [
                  core_analytics_content_views.contentTypeId,
                  core_analytics_content_views.itemId,
                  core_analytics_content_views.day,
                ],
                set: {
                  count: sql`${core_analytics_content_views.count} + ${amount}`,
                },
              })
              .returning({ day: core_analytics_content_views.day }),
          ),
        );
  const [row] = await writer
    .insert(core_content_views)
    .values({ ...record, count: amount, updatedAt: now })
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
 * Removes the view counts of a deleted record, dated ones included, inside the
 * deleting transaction. A no-op for a type without `views`. Server-only.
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
  await tx
    .delete(core_analytics_content_views)
    .where(
      and(
        eq(core_analytics_content_views.contentTypeId, definition.id),
        eq(core_analytics_content_views.itemId, contentIdKey(itemId)),
      ),
    );
};
