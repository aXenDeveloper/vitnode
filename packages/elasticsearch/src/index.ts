import type { ClientOptions, estypes } from "@elastic/elasticsearch";
import type { ContentId } from "@vitnode/api/content";
import type {
  SearchDocument,
  SearchHit,
  SearchProviderApiPlugin,
  SearchQueryParams,
  SearchResult,
} from "@vitnode/api/models/search";

import { Client, errors, HttpConnection } from "@elastic/elasticsearch";
import { SearchDocumentsRejectedError } from "@vitnode/api/models/search";
import {
  clearOrphanedSearchStore,
  queueSearchStoreFill,
} from "@vitnode/api/modules/search/lib/rebuild";

const DEFAULT_INDEX = "vitnode";
const DEFAULT_SIZE = 20;
const MAX_SIZE = 100;
const MAX_SEARCH_OFFSET = 10_000;
// Terms per delete-by-query, well under the 65,536 `terms` default limit.
const DELETE_MANY_CHUNK = 1000;
/** More collections than any install registers; terms buckets need a bound. */
const MAX_TYPE_BUCKETS = 100;

/**
 * The client's default connection needs undici's `Pool`, which Bun's built-in
 * undici does not implement: every request would fail there. The cast is for the
 * client's typings, which mix the ESM and CommonJS copies of this class.
 */
const BunConnection = HttpConnection as unknown as ClientOptions["Connection"];

const parseSearchOffset = (
  cursor: string | undefined,
  max: number,
): number | undefined => {
  if (!cursor) return undefined;

  const parsed = Number(cursor);
  if (!Number.isSafeInteger(parsed) || parsed < 0) return undefined;

  return Math.min(parsed, max);
};

interface RankingOptions {
  authorBoost?: { authorIds: number[]; weight: number };
  timeDecay?: { decay?: number; offset?: string; scale?: string };
}

export interface ElasticsearchAdapterOptions {
  apiKey?: string;
  cloudId?: string;
  index?: string;
  node?: string;
  password?: string;
  ranking?: RankingOptions;
  username?: string;
}

interface EsSource {
  accessScopeCount?: number;
  /** `family:scopeId` of every access scope the item is filed in. */
  accessScopes?: string[];
  authorIds?: number[];
  containerId: null | number;
  containerType: null | string;
  content: string;
  createdAt: string;
  imageId?: null | number;
  isHidden?: boolean;
  isPublic: boolean;
  itemId?: number;
  itemKey?: string;
  itemType: string;
  languageCode: string;
  metadata: Record<string, unknown>;
  pluginId: string;
  /** Active topic tag ids: exact `term` filters, one per required tag. */
  tagIds?: number[];
  /** The same tags' labels, analyzed for ordinary text search. */
  tagLabels?: string;
  title: string;
  url: null | string;
}

const docId = (
  itemType: string,
  itemId: ContentId,
  languageCode: string,
): string => `${itemType}:${String(itemId)}:${languageCode}`;

interface EsErrorBody {
  error?: { type?: string };
}

const isErrorOfType = (error: unknown, type: string): boolean =>
  error instanceof errors.ResponseError &&
  (error.body as EsErrorBody | undefined)?.error?.type === type;

const toSource = (doc: SearchDocument): EsSource => ({
  // `SearchModel` resolves ownership before any provider sees the document, so
  // this fallback is only for a provider called directly - it must never be the
  // reason a mirrored document disagrees with the canonical row.
  pluginId: doc.pluginId ?? "core",
  itemType: doc.itemType,
  ...(typeof doc.itemId === "number" ? { itemId: doc.itemId } : {}),
  itemKey: String(doc.itemId),
  languageCode: doc.languageCode ?? "",
  authorIds: [...new Set(doc.authorIds ?? [])],
  title: doc.title,
  content: doc.content,
  containerType: doc.containerType ?? null,
  containerId: doc.containerId ?? null,
  accessScopes: [...new Set(doc.accessScopes ?? [])],
  accessScopeCount: new Set(doc.accessScopes ?? []).size,
  tagIds: [...new Set(doc.tagIds ?? [])],
  tagLabels: [...new Set(doc.tagLabels ?? [])].join(" "),
  url: doc.url ?? null,
  isPublic: doc.isPublic ?? true,
  isHidden: doc.isHidden ?? false,
  imageId: doc.imageId ?? null,
  metadata: doc.metadata ?? {},
  createdAt: (doc.createdAt instanceof Date
    ? doc.createdAt
    : new Date(doc.createdAt)
  ).toISOString(),
});

const visibleFilter = (
  params: SearchQueryParams,
): estypes.QueryDslQueryContainer => {
  const access = params.hiddenAccess;
  const viewer: estypes.QueryDslQueryContainer[] = [
    ...(access?.authorId === undefined
      ? []
      : [{ term: { authorIds: access.authorId } }]),
    ...(access?.itemTypes.length
      ? [{ terms: { itemType: [...access.itemTypes] } }]
      : []),
  ];
  if (viewer.length === 0) return { term: { isPublic: true } };

  return {
    bool: {
      minimum_should_match: 1,
      should: [
        { term: { isPublic: true } },
        {
          bool: {
            filter: [
              { term: { isHidden: true } },
              { bool: { minimum_should_match: 1, should: viewer } },
            ],
          },
        },
      ],
    },
  };
};

const buildFilters = (
  params: SearchQueryParams,
): estypes.QueryDslQueryContainer[] => {
  const filter: estypes.QueryDslQueryContainer[] = [];

  if (params.languageCode) {
    // Language-agnostic rows (empty `languageCode`) match every locale.
    filter.push({ terms: { languageCode: [params.languageCode, ""] } });
  }
  if (params.itemTypes?.length) {
    filter.push({ terms: { itemType: params.itemTypes } });
  }
  if (params.authorId !== undefined) {
    filter.push({ term: { authorIds: params.authorId } });
  }
  if (params.authorIds?.length) {
    filter.push({ terms: { authorIds: [...params.authorIds] } });
  }
  // Every selected tag is required: one exact `term` per id, in the filter
  // context, so tags narrow the hits before scoring, counts and pagination.
  for (const tagId of new Set(params.tagIds ?? [])) {
    filter.push({ term: { tagIds: tagId } });
  }
  if (params.containerId !== undefined) {
    filter.push({ term: { containerId: params.containerId } });
  }
  if (params.dateFrom || params.dateTo) {
    filter.push({
      range: {
        createdAt: {
          gte: params.dateFrom?.toISOString(),
          lte: params.dateTo?.toISOString(),
        },
      },
    });
  }
  if (!params.includePrivate) {
    filter.push(visibleFilter(params));
  }
  if (params.accessScopes) {
    // Every scope of the document has to be allowed: `terms_set` matches when
    // as many of its tokens are in the list as it has tokens. A document in no
    // scope has none, which `exists` cannot see, so it passes on its own.
    filter.push({
      bool: {
        minimum_should_match: 1,
        should: [
          { bool: { must_not: { exists: { field: "accessScopes" } } } },
          {
            terms_set: {
              accessScopes: {
                minimum_should_match_field: "accessScopeCount",
                terms: [...params.accessScopes],
              },
            },
          },
        ],
      },
    });
  }

  return filter;
};

const buildRankingFunctions = (
  ranking: RankingOptions,
): estypes.QueryDslFunctionScoreContainer[] => {
  const functions: estypes.QueryDslFunctionScoreContainer[] = [];

  if (ranking.timeDecay) {
    functions.push({
      gauss: {
        createdAt: {
          scale: ranking.timeDecay.scale ?? "30d",
          offset: ranking.timeDecay.offset ?? "1d",
          decay: ranking.timeDecay.decay ?? 0.5,
        },
      },
    });
  }
  if (ranking.authorBoost && ranking.authorBoost.authorIds.length > 0) {
    functions.push({
      filter: { terms: { authorIds: ranking.authorBoost.authorIds } },
      weight: ranking.authorBoost.weight,
    });
  }

  return functions;
};

const buildQuery = (
  params: SearchQueryParams,
  ranking: RankingOptions | undefined,
): estypes.QueryDslQueryContainer => {
  const term = params.term?.trim();
  const must: estypes.QueryDslQueryContainer[] = term
    ? [
        {
          multi_match: {
            query: term,
            fields: ["title^3", "tagLabels^2", "content"],
            type: "best_fields",
          },
        },
      ]
    : [{ match_all: {} }];

  const base: estypes.QueryDslQueryContainer = {
    bool: { must, filter: buildFilters(params) },
  };

  const scoresByRelevance =
    params.sort !== "newest" && params.sort !== "oldest";
  const functions = ranking ? buildRankingFunctions(ranking) : [];

  if (term && scoresByRelevance && functions.length > 0) {
    return {
      function_score: {
        query: base,
        functions,
        score_mode: "sum",
        boost_mode: "multiply",
      },
    };
  }

  return base;
};

const buildSort = (params: SearchQueryParams): estypes.Sort => {
  if (params.sort === "newest") return [{ createdAt: { order: "desc" } }];
  if (params.sort === "oldest") return [{ createdAt: { order: "asc" } }];

  return ["_score", { createdAt: { order: "desc" } }];
};

const mapHit = (hit: estypes.SearchHit<EsSource>): null | SearchHit => {
  const source = hit._source;
  if (!source) return null;

  const itemId: ContentId | undefined = source.itemId ?? source.itemKey;
  if (itemId === undefined) return null;

  return {
    id: typeof itemId === "number" ? itemId : 0,
    pluginId: source.pluginId,
    itemType: source.itemType,
    itemId,
    languageCode: source.languageCode,
    authorId: source.authorIds?.[0] ?? null,
    authorIds: source.authorIds ?? [],
    authors: [],
    title: source.title,
    content: source.content,
    containerType: source.containerType,
    containerId: source.containerId,
    url: source.url,
    isHidden: source.isHidden ?? false,
    image: null,
    imageId: source.imageId ?? null,
    isPublic: source.isPublic,
    metadata: source.metadata,
    createdAt: new Date(source.createdAt),
    score: hit._score ?? null,
    author: null,
  };
};

export const ElasticsearchSearchAdapter = (
  options: ElasticsearchAdapterOptions,
): SearchProviderApiPlugin => {
  const index = options.index ?? DEFAULT_INDEX;
  let client: Client | undefined;
  let ensured = false;
  let ensuring: Promise<void> | undefined;

  const getClient = (): Client => {
    if (!(options.node || options.cloudId)) {
      throw new Error(
        "Missing Elasticsearch configuration: provide `node` or `cloudId`.",
      );
    }

    client ??= new Client({
      ...(process.versions.bun ? { Connection: BunConnection } : {}),
      node: options.node,
      cloud: options.cloudId ? { id: options.cloudId } : undefined,
      auth: options.apiKey
        ? { apiKey: options.apiKey }
        : options.username
          ? { username: options.username, password: options.password ?? "" }
          : undefined,
    });

    return client;
  };

  /** Creates the index unless it exists. `true` when this call created it. */
  const createIndexIfMissing = async (): Promise<boolean> => {
    const es = getClient();
    if (await es.indices.exists({ index })) {
      await es.indices.putMapping({
        index,
        properties: {
          accessScopeCount: { type: "integer" },
          accessScopes: { type: "keyword" },
          imageId: { type: "integer" },
          isHidden: { type: "boolean" },
          itemKey: { type: "keyword" },
          // Existing documents get the tag fields on the next rebuild; until
          // then a tag filter finds only re-indexed items.
          tagIds: { type: "integer" },
          tagLabels: { type: "text" },
        },
      });

      return false;
    }

    try {
      await es.indices.create({
        index,
        mappings: {
          properties: {
            pluginId: { type: "keyword" },
            itemType: { type: "keyword" },
            itemId: { type: "integer" },
            itemKey: { type: "keyword" },
            languageCode: { type: "keyword" },
            authorIds: { type: "integer" },
            title: { type: "text" },
            content: { type: "text" },
            containerType: { type: "keyword" },
            containerId: { type: "integer" },
            accessScopes: { type: "keyword" },
            accessScopeCount: { type: "integer" },
            tagIds: { type: "integer" },
            tagLabels: { type: "text" },
            url: { type: "keyword" },
            isPublic: { type: "boolean" },
            isHidden: { type: "boolean" },
            imageId: { type: "integer" },
            createdAt: { type: "date" },
            metadata: { type: "object", enabled: false },
          },
        },
      });

      return true;
    } catch (error) {
      if (!isErrorOfType(error, "resource_already_exists_exception")) {
        throw error;
      }

      return false;
    }
  };

  /** Empties the index and refreshes it, so the next search sees none of it. */
  const clearLeftovers = async (): Promise<number> => {
    const { deleted } = await getClient().deleteByQuery({
      index,
      conflicts: "proceed",
      query: { match_all: {} },
      refresh: true,
    });

    return deleted ?? 0;
  };

  /**
   * Makes sure the index exists and belongs to this database, once per process.
   * A newly created index is empty, so creating one queues a rebuild from the
   * canonical table; an existing one is emptied when that table is empty. Both
   * use the context of whichever request got here first.
   */
  const ensureIndex = async (
    c: Parameters<SearchProviderApiPlugin["index"]>[0],
  ): Promise<void> => {
    if (ensured) return;
    ensuring ??= createIndexIfMissing().then(async created => {
      if (created) await queueSearchStoreFill(c);
      else await clearOrphanedSearchStore(c, clearLeftovers);
    });

    try {
      await ensuring;
      ensured = true;
    } catch (error) {
      ensuring = undefined;
      throw error;
    }
  };

  const deleteMany: SearchProviderApiPlugin["deleteMany"] = async (
    c,
    itemType,
    itemIds,
  ) => {
    if (itemIds.length === 0) return;
    await ensureIndex(c);

    for (let start = 0; start < itemIds.length; start += DELETE_MANY_CHUNK) {
      const chunk = itemIds.slice(start, start + DELETE_MANY_CHUNK);
      const numericIds = chunk.filter(id => typeof id === "number");

      // One delete-by-query at a time: each scans the index.
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      await getClient().deleteByQuery(
        {
          index,
          query: {
            bool: {
              filter: [{ term: { itemType } }],
              minimum_should_match: 1,
              should: [
                { terms: { itemKey: chunk.map(String) } },
                ...(numericIds.length > 0
                  ? [{ terms: { itemId: numericIds } }]
                  : []),
              ],
            },
          },
        },
        { ignore: [404] },
      );
    }
  };

  return {
    name: "elasticsearch",
    // `languageScopedDelete`: `delete` below removes only that language's
    // document when it is given one, so taking the Polish translation down
    // leaves the English document in place.
    capabilities: {
      facets: true,
      timeDecay: true,
      authorBoost: true,
      languageScopedDelete: true,
      tagFilters: true,
    },

    /**
     * How many documents this index holds for one collection.
     *
     * `_count` rather than a search: it returns a number without fetching a
     * single document, so a diagnostic over a large index costs the same as one
     * over an empty one. `languageCode` narrows it to a single translation,
     * which is what makes per-locale drift visible - "Polish is missing forty
     * documents" is not something a total can say.
     *
     * A missing index means zero rather than an error: an install that has never
     * rebuilt has no index yet, and that is drift to report, not a crash.
     */
    count: async (_c, { itemType, languageCode }) => {
      const response = await getClient().count(
        {
          index,
          query: {
            bool: {
              filter: [
                { term: { itemType } },
                ...(languageCode === undefined
                  ? []
                  : [{ term: { languageCode } }]),
              ],
            },
          },
        },
        { ignore: [404] },
      );

      return response.count ?? 0;
    },

    // Anonymous filters return an ordered bucket for every collection,
    // including empty ones. A top-N terms aggregation can drop rare types.
    countCollections: async (_c, itemTypes: readonly string[]) => {
      const response = await getClient()
        .search<never, Record<"types", estypes.AggregationsFiltersAggregate>>({
          index,
          size: 0,
          track_total_hits: false,
          allow_partial_search_results: false,
          aggs: {
            types: {
              filters: {
                filters: itemTypes.map(itemType => ({ term: { itemType } })),
              },
            },
          },
        })
        .catch((error: unknown) => {
          if (isErrorOfType(error, "index_not_found_exception")) return null;
          throw error;
        });
      if (response === null) return new Map(itemTypes.map(type => [type, 0]));

      const buckets = response.aggregations?.types.buckets;
      if (
        response.timed_out ||
        response._shards.failed !== 0 ||
        !Array.isArray(buckets) ||
        buckets.length !== itemTypes.length ||
        buckets.some(
          bucket =>
            !Number.isSafeInteger(bucket.doc_count) || bucket.doc_count < 0,
        )
      )
        throw new Error("Incomplete Elasticsearch collection counts.");

      return new Map(itemTypes.map((type, i) => [type, buckets[i].doc_count]));
    },

    index: async (c, doc) => {
      await ensureIndex(c);
      await getClient().index({
        index,
        id: docId(doc.itemType, doc.itemId, doc.languageCode ?? ""),
        document: toSource(doc),
      });
    },

    bulkIndex: async (c, docs) => {
      if (docs.length === 0) return;
      await ensureIndex(c);

      const operations = docs.flatMap(doc => [
        {
          index: {
            _index: index,
            _id: docId(doc.itemType, doc.itemId, doc.languageCode ?? ""),
          },
        },
        toSource(doc),
      ]);

      const response = await getClient().bulk({ operations, refresh: false });
      if (!response.errors) return;

      // A bulk request answers 200 even when it refused some of the documents.
      const refused = response.items.flatMap(({ index: item }) =>
        item?.error ? [item] : [],
      );
      throw new SearchDocumentsRejectedError(
        `Elasticsearch refused ${refused.length} of ${docs.length} documents. First: ${refused[0]?._id}: ${refused[0]?.error?.reason ?? refused[0]?.error?.type}`,
      );
    },

    // One document per language shares an (itemType, itemId), so removing
    // every language variant takes a query. A named language is one known
    // document id - a plain delete, no index scan; a missing one is fine.
    delete: async (c, itemType, itemId, languageCode) => {
      if (languageCode !== undefined) {
        await getClient().delete(
          { index, id: docId(itemType, itemId, languageCode) },
          { ignore: [404] },
        );

        return;
      }

      await deleteMany(c, itemType, [itemId]);
    },

    deleteMany,

    clear: async (_c, itemType) => {
      await getClient().deleteByQuery(
        {
          index,
          query: itemType ? { term: { itemType } } : { match_all: {} },
        },
        { ignore: [404] },
      );
    },

    ping: async () => {
      try {
        return await getClient().ping();
      } catch {
        return false;
      }
    },

    /**
     * Matching documents per collection, for the type filter's counts. The same
     * query as {@link search} with no hits fetched, grouped by `itemType`.
     */
    countByType: async (c, params) => {
      await ensureIndex(c);

      const res = await getClient().search<
        EsSource,
        Record<"types", estypes.AggregationsStringTermsAggregate>
      >({
        index,
        size: 0,
        query: buildQuery(params, undefined),
        aggs: {
          types: { terms: { field: "itemType", size: MAX_TYPE_BUCKETS } },
        },
      });

      const buckets = res.aggregations?.types.buckets;

      return Object.fromEntries(
        (Array.isArray(buckets) ? buckets : []).map(bucket => [
          String(bucket.key),
          bucket.doc_count,
        ]),
      );
    },

    search: async (c, params): Promise<SearchResult> => {
      await ensureIndex(c);

      const size = Math.min(params.first ?? DEFAULT_SIZE, MAX_SIZE);
      const from =
        parseSearchOffset(params.cursor, MAX_SEARCH_OFFSET - size) ?? 0;

      const res = await getClient().search<EsSource>({
        index,
        from,
        size,
        // Pages stop at `MAX_SEARCH_OFFSET` anyway, so counting past it is work
        // nobody can use; beyond it the total reads as "at least" this many.
        track_total_hits: MAX_SEARCH_OFFSET,
        query: buildQuery(params, options.ranking),
        sort: buildSort(params),
      });

      const total =
        typeof res.hits.total === "number"
          ? res.hits.total
          : (res.hits.total?.value ?? 0);
      const edges = res.hits.hits
        .map(mapHit)
        .filter((hit): hit is SearchHit => hit !== null);

      return {
        edges,
        pageInfo: {
          totalCount: total,
          count: edges.length,
          hasNextPage: from + edges.length < total,
          hasPreviousPage: from > 0,
          startCursor: from,
          endCursor: from + edges.length,
        },
      };
    },
  };
};
