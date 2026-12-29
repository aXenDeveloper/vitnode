import type { Context } from "hono";

import { core_search_index } from "@/database/search";

import {
  rebuildSearchIndexTask,
  searchRebuildDedupeKey,
} from "../tasks/rebuild-index.task";

/**
 * Queues a rebuild of the search index, or of one collection.
 *
 * Deduplicated: while the same rebuild is waiting or running, another request
 * for it is dropped, so a double click or a check that fires twice cannot stack
 * clears on top of each other.
 */
export const queueSearchRebuild = async (
  c: Context,
  { itemType }: { itemType?: string } = {},
) =>
  await c
    .get("queue")
    .dispatch(rebuildSearchIndexTask, itemType ? { itemType } : {}, {
      dedupeKey: searchRebuildDedupeKey(itemType),
    });

/**
 * Fills a search store the provider has just created.
 *
 * For a provider that keeps its own store (Elasticsearch): call it right after
 * creating the index, with the request's context. A new store is empty, so when
 * the canonical table already holds documents - the engine was switched on, or
 * its data was wiped - a full rebuild is queued to copy them in. Nothing is
 * queued on a fresh install or for an engine that reads the canonical table.
 *
 * Never throws: it runs inside whatever request happened to create the store,
 * and failing that request would not bring the documents back. A failure is
 * logged, and the scheduled drift check queues the rebuild later.
 */
export const queueSearchStoreFill = async (c: Context): Promise<void> => {
  try {
    if (c.get("search").isCanonicalStorage()) return;

    const [row] = await c
      .get("db")
      .select({ id: core_search_index.id })
      .from(core_search_index)
      .limit(1);
    if (!row) return;

    await queueSearchRebuild(c);
    await c
      .get("log")
      .warn(
        "[search] The search engine created a new, empty index. A full rebuild was queued to fill it from the canonical table.",
      );
  } catch (error) {
    // oxlint-disable-next-line no-console
    console.error(
      "[search] Could not queue a rebuild for the new search index; the drift check will retry.",
      error,
    );
  }
};
