import type { Client } from "./client";

import { answerOf, api, CORE_PLUGIN } from "./client";

const POLL_MS = 1000;
const TIMEOUT_MS = 120_000;

interface SearchStatus {
  collections: {
    documents: number;
    /** `null` when the engine reads the Postgres index itself. */
    engineDocuments: null | number;
    hasIndexer: boolean;
    itemType: string;
    lastIndexedAt: null | string;
  }[];
  engine: string;
}

const readStatus = async (admin: Client): Promise<SearchStatus> =>
  await admin.send<SearchStatus>(
    api(CORE_PLUGIN, "/admin/debug/search/status"),
  );

/**
 * Rebuilds the search index after `backdate` moved the content's dates. An
 * engine with a store of its own (Elasticsearch) keeps the dates it was sent
 * when the posts were made, and profile timelines and search show those. Does
 * nothing when search runs on Postgres, whose rows `backdate` dates itself.
 */
export const rebuildDemoSearch = async (
  admin: Client,
  log: (line: string) => void,
): Promise<void> => {
  const before = await readStatus(admin);
  const waiting = new Map(
    before.collections
      .filter(row => row.hasIndexer && row.documents > 0)
      .map(row => [row.itemType, row]),
  );
  if (!before.collections.some(row => row.engineDocuments !== null)) return;

  const queued = await admin.request(
    api(CORE_PLUGIN, "/admin/debug/search/rebuild"),
    { body: {}, method: "POST" },
  );
  if (!queued.ok) throw new Error(answerOf(queued));

  // The rebuild runs in the queue, one collection after another.
  const deadline = Date.now() + TIMEOUT_MS;
  while (waiting.size > 0 && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, POLL_MS));
    for (const row of (await readStatus(admin)).collections) {
      const old = waiting.get(row.itemType);
      if (
        old &&
        row.lastIndexedAt !== old.lastIndexedAt &&
        row.documents >= old.documents &&
        row.engineDocuments === row.documents
      ) {
        waiting.delete(row.itemType);
      }
    }
  }
  log(
    waiting.size === 0
      ? `rebuilt the ${before.engine} search index with the new dates`
      : `The search index is still rebuilding (${[...waiting.keys()].join(", ")}). Profile timelines and search show the old dates until it finishes; check AdminCP > Debug > Search.`,
  );
};
