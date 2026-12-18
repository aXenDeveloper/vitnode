import type { Context } from "hono";

import { count, inArray } from "drizzle-orm";

import { core_search_index } from "@/database/search";

/** One collection's documents in the canonical table and in the engine. */
export interface SearchCollectionDrift {
  canonical: number;
  engine: number;
  itemType: string;
}

/**
 * The collections whose engine store disagrees with the canonical table.
 *
 * Only for an engine with a store of its own (Elasticsearch): one that reads
 * the canonical table cannot drift from it, so this answers `[]` without
 * counting. A collection the engine cannot count is left out rather than
 * guessed at, and so is one with no rebuild indexer, since nothing could repair
 * it. Counting never fetches documents, so this stays cheap on a large index.
 *
 * @param itemTypes Only these collections. Omitted, every one with an indexer.
 */
export const searchCollectionsOutOfSync = async (
  c: Context,
  itemTypes?: readonly string[],
): Promise<SearchCollectionDrift[]> => {
  const search = c.get("search");
  if (search.isCanonicalStorage()) return [];

  const rebuildable = new Set(
    c.get("core").searchIndexers.map(indexer => indexer.itemType),
  );
  const candidates = itemTypes
    ? [...new Set(itemTypes)].filter(itemType => rebuildable.has(itemType))
    : [...rebuildable];
  if (candidates.length === 0) return [];

  const [rows, counts] = await Promise.all([
    c
      .get("db")
      .select({ documents: count(), itemType: core_search_index.itemType })
      .from(core_search_index)
      .where(inArray(core_search_index.itemType, candidates))
      .groupBy(core_search_index.itemType),
    search.countCollections(candidates),
  ]);
  const canonicalByType = new Map(
    rows.map(row => [row.itemType, row.documents]),
  );

  const drift: SearchCollectionDrift[] = [];
  for (const itemType of candidates) {
    const canonical = canonicalByType.get(itemType) ?? 0;
    const engine = counts.get(itemType);
    if (engine !== undefined && engine !== canonical)
      drift.push({ canonical, engine, itemType });
  }
  return drift;
};
