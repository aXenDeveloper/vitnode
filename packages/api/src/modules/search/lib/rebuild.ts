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

const hasCanonicalDocuments = async (c: Context): Promise<boolean> => {
  const [row] = await c
    .get("db")
    .select({ id: core_search_index.id })
    .from(core_search_index)
    .limit(1);

  return row !== undefined;
};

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
    if (!(await hasCanonicalDocuments(c))) return;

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

/**
 * Empties a search store that was filled from another database.
 *
 * For a provider that keeps its own store (Elasticsearch): call it when the
 * store already exists, before the first query. The canonical table is the
 * source of truth, so when it's empty every document in the store is a leftover
 * - the database was recreated and the engine's data was not. Waiting for the
 * drift check would show them on a new site for minutes.
 *
 * Never throws, like {@link queueSearchStoreFill}: a failure is logged, and the
 * scheduled drift check removes the leftovers later.
 *
 * @param clear Deletes every document in the store, visible to the next query,
 * and returns how many there were.
 */
export const clearOrphanedSearchStore = async (
  c: Context,
  clear: () => Promise<number>,
): Promise<void> => {
  try {
    if (c.get("search").isCanonicalStorage()) return;
    if (await hasCanonicalDocuments(c)) return;

    const cleared = await clear();
    if (cleared === 0) return;

    await c
      .get("log")
      .warn(
        `[search] The search engine held ${cleared} documents, but the canonical table is empty. They came from another database and were removed.`,
      );
  } catch (error) {
    // oxlint-disable-next-line no-console
    console.error(
      "[search] Could not check the search index for leftover documents; the drift check will retry.",
      error,
    );
  }
};
