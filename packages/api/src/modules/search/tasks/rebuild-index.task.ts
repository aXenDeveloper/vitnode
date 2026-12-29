import type { Context } from "hono";

import { and, eq, inArray, like } from "drizzle-orm";
import { z } from "zod";

import { buildQueueTask } from "@/builders";
import { core_queue } from "@/database/queue";
import {
  normalizeSearchIndexerPage,
  searchDocumentOwner,
  SearchDocumentsRejectedError,
} from "@/models/search";

import { searchCollectionsOutOfSync } from "../lib/engine-drift";

const PAGE_SIZE = 200;

const TASK_NAME = "rebuild-search-index";
const REBUILD_KEY_PREFIX = "search-rebuild:";

/**
 * The dedupe key of a rebuild, so the same rebuild is never queued twice while
 * one is waiting or running: one for the whole index, one per collection.
 */
export const searchRebuildDedupeKey = (itemType?: string): string =>
  `${REBUILD_KEY_PREFIX}${itemType ?? "*"}`;

/** The dedupe key of a conditional rebuild a drift check queued. */
export const searchSyncDedupeKey = (itemType: string): string =>
  `search-sync:${itemType}`;

/**
 * Whether an unconditional rebuild is waiting or running. A conditional one
 * defers to it: that rebuild repairs the collection anyway, and two clearing
 * the same documents at once would leave holes.
 */
const isRebuildActive = async (c: Context): Promise<boolean> => {
  const [row] = await c
    .get("db")
    .select({ id: core_queue.id })
    .from(core_queue)
    .where(
      and(
        eq(core_queue.name, TASK_NAME),
        inArray(core_queue.status, ["pending", "processing"]),
        like(core_queue.dedupeKey, `${REBUILD_KEY_PREFIX}%`),
      ),
    )
    .limit(1);

  return row !== undefined;
};

/**
 * Whether any rebuild that clears `itemType` is waiting or running, a
 * conditional one included. Until it ends, a document written for that
 * collection may be cleared again, and stays missing if the rebuild fails.
 */
export const isSearchRebuildQueued = async (
  c: Context,
  itemType: string,
): Promise<boolean> => {
  const rows = await c
    .get("db")
    .select({ payload: core_queue.payload })
    .from(core_queue)
    .where(
      and(
        eq(core_queue.name, TASK_NAME),
        inArray(core_queue.status, ["pending", "processing"]),
      ),
    );

  return rows.some(
    ({ payload }) =>
      payload.itemType === undefined || payload.itemType === itemType,
  );
};

export const rebuildSearchIndexTask = buildQueueTask({
  name: TASK_NAME,
  payload: z.object({
    /**
     * Rebuild only when the collection still differs between the canonical
     * table and the engine when the task runs, and no other rebuild is queued.
     * What a drift check queues, so a gap that has since closed costs nothing.
     */
    ifOutOfSync: z.boolean().optional(),
    itemType: z.string().min(1).optional(),
  }),
  description:
    "Clear and rebuild the content search index. With no `itemType` payload it rebuilds every registered indexer; with one it rebuilds just that collection. With `ifOutOfSync` it first checks that the collection still differs from the canonical table.",
  handler: async (c, { ifOutOfSync, itemType }) => {
    const search = c.get("search");

    if (ifOutOfSync) {
      if (await isRebuildActive(c)) return;
      const drift = await searchCollectionsOutOfSync(
        c,
        itemType ? [itemType] : undefined,
      );
      if (drift.length === 0) return;
    }

    const indexers = c
      .get("core")
      .searchIndexers.filter(
        indexer => !itemType || indexer.itemType === itemType,
      );

    // Clearing a collection nothing can rebuild is a delete, not a rebuild. The
    // route rejects this too, but the check has to be here as well: a queue task
    // can be dispatched directly, and a job queued while an indexer was still
    // registered can drain after the plugin is gone.
    if (itemType && indexers.length === 0) {
      throw new Error(
        `[Search] Cannot rebuild collection "${itemType}": no search indexer is registered. Its documents were left alone - they may still be maintained by live writes, so remove them explicitly if that is what you meant.`,
      );
    }

    // Scope the clear to the target collection so a single-collection reindex
    // never wipes the rest of the index.
    await search.clear(itemType);

    let rejected: SearchDocumentsRejectedError | undefined;

    for (const indexer of indexers) {
      // The cursor advances by source rows read, never by documents produced: an
      // indexer may emit several documents per item, or none for a page whose
      // rows it cannot project. Ending on an empty document array would stop the
      // rebuild at the first such page and never reach the rows after it.
      //
      // A legacy indexer returning a bare array is normalized to the same shape,
      // where a non-empty page reports the requested limit - the only cursor the
      // old contract ever had.
      for (let offset = 0; ;) {
        const page = normalizeSearchIndexerPage(
          await indexer.load(c, offset, PAGE_SIZE),
          PAGE_SIZE,
        );
        if (page.itemsRead === 0) break;

        if (page.documents.length > 0) {
          // This task runs inside the core cron request, so the request's plugin
          // is not the owner. Stamp the registering plugin on any document that
          // did not name one, or a rebuild would relabel it as core.
          try {
            await search.bulkIndex(
              page.documents.map(document => ({
                ...document,
                pluginId:
                  searchDocumentOwner(document.pluginId) ?? indexer.pluginId,
              })),
            );
          } catch (error) {
            // The collection is already cleared: a few refused documents must
            // not leave the pages after them out of the index.
            if (!(error instanceof SearchDocumentsRejectedError)) throw error;
            rejected ??= error;
          }
        }

        offset += page.itemsRead;
      }
    }

    if (rejected) throw rejected;
  },
});
