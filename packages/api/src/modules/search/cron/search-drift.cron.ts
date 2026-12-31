import type { Context } from "hono";

import { buildCron } from "@/lib/cron";

import { searchCollectionsOutOfSync } from "../lib/engine-drift";
import {
  rebuildSearchIndexTask,
  searchSyncDedupeKey,
} from "../tasks/rebuild-index.task";

/**
 * How long a difference has to last before it is repaired. A save writes the
 * canonical row and then the engine document, so a count taken in between sees
 * a gap that closes on its own; the queued task counts again after this.
 */
export const SEARCH_DRIFT_GRACE_MS = 2 * 60 * 1000;

/**
 * Compares every collection's documents in the canonical table with the ones
 * the engine holds, and repairs the ones that disagree. For an engine with its
 * own store only - Elasticsearch - and a no-op on Postgres.
 *
 * It catches what live writes miss: engine writes that failed while it was
 * down, an index wiped or replaced behind VitNode's back. Each drifted
 * collection gets a conditional rebuild that runs after
 * {@link SEARCH_DRIFT_GRACE_MS} and does nothing if the counts agree by then.
 */
export const checkSearchDrift = async (c: Context): Promise<void> => {
  const drifted = await searchCollectionsOutOfSync(c);
  if (drifted.length === 0) return;

  const availableAt = new Date(Date.now() + SEARCH_DRIFT_GRACE_MS);
  const queued: string[] = [];

  for (const { itemType, engine, canonical } of drifted) {
    // One by one, so the log keeps the order of the collections.
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    const { deduplicated } = await c
      .get("queue")
      .dispatch(
        rebuildSearchIndexTask,
        { ifOutOfSync: true, itemType },
        { availableAt, dedupeKey: searchSyncDedupeKey(itemType) },
      );
    if (!deduplicated) queued.push(`${itemType} ${engine}/${canonical}`);
  }
  if (queued.length === 0) return;

  await c
    .get("log")
    .warn(
      `[search] The search engine is out of sync with the canonical table (engine/canonical documents: ${queued.join(", ")}). Those collections are rebuilt if it lasts.`,
    );
};

export const searchDriftCron = buildCron({
  name: "search-drift",
  description:
    "Compare the search engine's documents with the canonical index, and rebuild the collections that drifted apart.",
  // Every ten minutes: grouped counts, no documents fetched.
  schedule: "*/10 * * * *",
  handler: checkSearchDrift,
});
