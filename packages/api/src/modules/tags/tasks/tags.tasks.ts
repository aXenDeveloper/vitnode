import type { Context } from "hono";

import { z } from "zod";

import type { ContentTaggedItem } from "@/content/tags/server/vocabulary";
import type { QueueDispatchOptions } from "@/models/queue";

import { buildQueueTask } from "@/builders";
import { contentPublicItemTag, contentPublicListTag } from "@/content/cache";
import { bumpContentPublicGeneration } from "@/content/server/public-cache";
import {
  contentTaggedItems,
  moveMergedContentTags,
} from "@/content/tags/server/vocabulary";
import { searchItemIdFromKey } from "@/models/search";
import { invalidatePageCacheTags } from "@/page-cache/store.server";

/** Records re-stamped per batch: one bounded read and one upsert each. */
export const CONTENT_TAG_BATCH_SIZE = 500;
/** Batches one task run handles before it queues the rest of the work. */
const BATCHES_PER_RUN = 20;

/**
 * Brings records whose tags changed up to date where readers meet them: their
 * search documents are re-stamped, and their cached public reads and pages
 * expire - after the change committed, so no reader caches the old tags again.
 */
const refreshTaggedRecords = async (
  c: Context,
  items: readonly ContentTaggedItem[],
): Promise<void> => {
  const contentTypes = c.get("core").contentTypes;
  await c.get("search").refreshTags(
    items.map(item => ({
      itemId: searchItemIdFromKey(
        contentTypes,
        item.contentTypeId,
        item.itemId,
      ),
      itemType: item.contentTypeId,
    })),
  );

  const byType = Map.groupBy(items, item => item.contentTypeId);
  await invalidatePageCacheTags(
    [...byType].flatMap(([contentTypeId, records]) => [
      contentPublicListTag(contentTypeId),
      ...records.map(record =>
        contentPublicItemTag(
          contentTypeId,
          searchItemIdFromKey(contentTypes, contentTypeId, record.itemId),
        ),
      ),
    ]),
    { mode: "hard" },
  );
  await Promise.all(
    [...byType.keys()].map(
      async contentTypeId =>
        await bumpContentPublicGeneration(c, contentTypeId),
    ),
  );
};

const REINDEX = "content-tags-reindex";
const MERGE = "content-tags-merge";

/**
 * Re-stamps the search documents of every record carrying a tag, and expires
 * their cached reads, in bounded batches - after a rename, archive, restore or
 * approval changed what readers should see. Resumable: `after` is where the
 * previous run stopped.
 */
export const reindexContentTagTask = buildQueueTask({
  name: REINDEX,
  payload: z.object({
    after: z
      .object({ contentTypeId: z.string(), itemId: z.string() })
      .optional(),
    tagId: z.number().int().positive(),
  }),
  description:
    "Re-stamp the search documents and expire the cached reads of every record carrying a tag after the tag was renamed, archived, restored or approved.",
  handler: async (c, { after, tagId }) => {
    let cursor = after;
    for (let batch = 0; batch < BATCHES_PER_RUN; batch++) {
      const items = await contentTaggedItems(c.get("db"), {
        after: cursor,
        limit: CONTENT_TAG_BATCH_SIZE,
        tagId,
      });
      if (items.length === 0) return;
      await refreshTaggedRecords(c, items);
      if (items.length < CONTENT_TAG_BATCH_SIZE) return;
      cursor = items.at(-1);
    }

    await queueContentTagReindex(c, tagId, cursor);
  },
});

/**
 * Moves a merged tag's associations to the tag it was merged into, a bounded
 * transaction per batch, and re-stamps the moved records' search documents.
 * Idempotent and resumable: a retry moves what is left.
 */
export const mergeContentTagTask = buildQueueTask({
  name: MERGE,
  payload: z.object({ sourceId: z.number().int().positive() }),
  description:
    "Move a merged tag's associations to the tag it was merged into, in batches, and re-stamp the moved records in search.",
  handler: async (c, { sourceId }) => {
    for (let batch = 0; batch < BATCHES_PER_RUN; batch++) {
      const { hasMore, items } = await c.get("db").transaction(
        async tx =>
          await moveMergedContentTags(tx, {
            limit: CONTENT_TAG_BATCH_SIZE,
            sourceId,
          }),
      );
      if (items.length > 0) await refreshTaggedRecords(c, items);
      if (!hasMore) return;
    }

    await queueContentTagMerge(c, sourceId);
  },
});

type QueueTransaction = QueueDispatchOptions["tx"];

/**
 * Queues the search re-stamp of a tag's records. Pass the transaction that
 * changed the tag, so the job commits with it.
 */
export const queueContentTagReindex = async (
  c: Context,
  tagId: number,
  after?: ContentTaggedItem,
  tx?: QueueTransaction,
) =>
  await c
    .get("queue")
    .dispatch(
      reindexContentTagTask,
      after ? { after, tagId } : { tagId },
      after ? { tx } : { dedupeKey: `${REINDEX}:${tagId}`, tx },
    );

/** Queues moving a merged tag's associations. Pass the merging transaction. */
export const queueContentTagMerge = async (
  c: Context,
  sourceId: number,
  tx?: QueueTransaction,
) =>
  await c
    .get("queue")
    .dispatch(
      mergeContentTagTask,
      { sourceId },
      { dedupeKey: `${MERGE}:${sourceId}`, tx },
    );
