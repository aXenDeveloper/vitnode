import type { Context } from "hono";

import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  gt,
  ilike,
  inArray,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";

import type { ContentId } from "@/content/ids";
import type { RegisteredContentType } from "@/content/registry";
import type { ContentTagSummary } from "@/content/types";
import type { SearchPopularitySignal } from "@/lib/search-popularity";
import type { SearchSuggestion } from "@/lib/search-suggestions";
import type { SearchTagSuggestion } from "@/lib/search-tags";

import { PostgresSearchAdapter } from "@/adapters/search/postgres";
import { defineCacheEntry } from "@/builders";
import { contentProtectedFileUrl } from "@/content/access/server/files";
import {
  contentSearchAllowedScopes,
  verifyContentSearchHits,
  withContentSearchAccessScopes,
} from "@/content/access/server/search";
import { contentIdFromKey, contentIdKey } from "@/content/ids";
import { contentLocalesMatch } from "@/content/locale";
import { core_content_containers as containers } from "@/database/content-containers";
import { core_files } from "@/database/files";
import { core_roles } from "@/database/roles";
import { core_search_index, core_search_popularity } from "@/database/search";
import { core_users } from "@/database/users";
import { containsLikePattern } from "@/lib/api/like-pattern";
import { parseImageDimensions } from "@/lib/api/upload";
import { runWithConcurrency } from "@/lib/run-with-concurrency";
import { searchIndexFilters } from "@/lib/search-filters";
import {
  deleteSearchPopularity,
  recordSearchPopularity,
} from "@/lib/search-popularity";
import {
  canonicalPopularSearchItems,
  canonicalSearchSuggestions,
} from "@/lib/search-suggestions";
import {
  currentSearchHitTags,
  searchTagSuggestions,
  withContentSearchTags,
} from "@/lib/search-tags";
import { storageUrlOf } from "@/lib/storage-url";
import { stripHtml } from "@/lib/strip-html";

const authorAvatarFile = alias(core_files, "search_author_avatar_file");
const authorColumns = {
  id: core_users.id,
  name: core_users.name,
  nameCode: core_users.nameCode,
  avatarColor: core_users.avatarColor,
  avatarKey: authorAvatarFile.key,
};
const toAuthor = (
  c: Context,
  {
    avatarKey,
    ...row
  }: Omit<SearchHitAuthor, "avatarUrl"> & {
    avatarKey: null | string;
  },
): SearchHitAuthor => ({
  ...row,
  avatarUrl: storageUrlOf(c, avatarKey),
});

/**
 * The ids of the most credited authors on what everybody may read, `limit` at
 * a time. Shared by every unrestricted viewer; a restricted viewer's list is
 * never cached.
 */
const searchTopAuthorsCache = defineCacheEntry({
  name: "search.top-authors",
  version: 1,
  key: (limit: number) => [limit],
  schema: z.array(z.number().int()),
  ttlSeconds: 5 * 60,
});

// Rows per multi-row upsert: 17 columns × 500 stays far below Postgres' 65,535
// bind-parameter cap while still turning a rebuild page into one round trip.
const BULK_UPSERT_CHUNK = 500;

/**
 * One searchable item (or one language of it), as an indexer or a write hands
 * it to {@link SearchModel}.
 */
export interface SearchDocument {
  /**
   * The access scopes the item is filed in, as `family:scopeId`. Filled in by
   * {@link SearchModel} from the content tables for every access-controlled
   * content type - whatever a builder passes is replaced.
   */
  accessScopes?: readonly string[];
  /** Users credited for the item, for author filters and author hits. */
  authorIds?: readonly number[];
  /** The forum, category or other container holding the item. */
  containerId?: number;
  containerType?: string;
  /** Searchable body text. HTML is stripped before it is indexed. */
  content: string;
  createdAt: Date;
  /** A `core_files` id shown as the hit's image. */
  imageId?: null | number;
  /**
   * With `isPublic: false`, still lets its authors and viewers with moderator
   * access to its item type find it. Hides nothing on its own. Defaults to
   * `false`.
   */
  isHidden?: boolean;
  /** Found by everyone. Defaults to `true`; `false` hides it from ordinary searches. */
  isPublic?: boolean;
  /** The item's id; with `itemType` (and `languageCode`) it identifies the document. */
  itemId: ContentId;
  /** The collection, e.g. a content type id. One indexer owns each item type. */
  itemType: string;
  // Locale of this projection. Multi-language content emits one document per
  // language; single-language content may leave it empty.
  languageCode?: string;
  /** Extra data returned with the hit. */
  metadata?: Record<string, unknown>;
  // The plugin that owns this item. Omit it and {@link SearchModel} falls back
  // to the request's plugin - which is only right while the request *is* the
  // owning plugin's, so a rebuild (it runs in the core cron request) must set it
  // explicitly.
  pluginId?: string;
  /**
   * Ids of the item's active topic tags. Filled in by {@link SearchModel} from
   * the tag table for every content type with `tags` - whatever a builder
   * passes is replaced.
   */
  tagIds?: readonly number[];
  /** The same tags' labels, matched by ordinary text search. Filled in with `tagIds`. */
  tagLabels?: readonly string[];
  title: string;
  updatedAt?: Date;
  /** Where the hit links to. */
  url?: string;
}

/** A search query: filters, sorting and cursor pagination. */
export interface SearchQueryParams {
  /**
   * The scope tokens the viewer may read: a document is found only when every
   * one of its `accessScopes` is listed. `null` or absent is no access filter.
   * {@link SearchModel} fills it in for the request's viewer.
   */
  accessScopes?: null | readonly string[];
  authorId?: number;
  authorIds?: readonly number[];
  containerId?: number;
  cursor?: string;
  dateFrom?: Date;
  dateTo?: Date;
  first?: number;
  /** Lets this viewer also find hidden documents they wrote or moderate. */
  hiddenAccess?: SearchHiddenAccess;
  /** Skips every visibility check - for admin and diagnostic reads only. */
  includePrivate?: boolean;
  itemTypes?: string[];
  // Restrict results to one locale (the viewer's). Rows with an empty
  // `languageCode` (language-agnostic content) always match.
  languageCode?: string;
  languageFallbacks?: SearchLanguageFallback[];
  /**
   * Skips the access rules of content scopes as well - only for staff routes
   * that already checked an AdminCP permission. Defaults to `false`.
   */
  skipAccess?: boolean;
  sort?: "newest" | "oldest" | "relevance";
  /**
   * Stable tag ids an item must **all** carry, ANDed with every other filter.
   * Resolve shared slugs with `resolveContentTagSlugs` first. A provider
   * without `capabilities.tagFilters` is not asked: {@link SearchModel}
   * answers from the canonical table instead, never ignoring the filter.
   */
  tagIds?: readonly number[];
  term?: string;
}

export interface SearchHiddenAccess {
  authorId?: number;
  itemTypes: readonly string[];
}

export interface SearchLanguageFallback {
  itemType: string;
  languageCode: string;
}

export const searchLanguageFallbacks = (
  contentTypes: readonly RegisteredContentType[],
  languageCode: string,
): SearchLanguageFallback[] =>
  contentTypes.flatMap(({ definition: { id, localization, search } }) =>
    search.enabled &&
    localization.enabled &&
    localization.fallback === "default" &&
    !contentLocalesMatch(localization.defaultLocale, languageCode)
      ? [{ itemType: id, languageCode: localization.defaultLocale }]
      : [],
  );

const NUMERIC_KEY = /^[1-9][0-9]{0,14}$/;

const parseItemKey = (
  contentTypes: readonly RegisteredContentType[],
  itemType: string,
) => {
  const contentType = contentTypes.find(
    entry => entry.definition.id === itemType,
  );
  return (key: string): ContentId =>
    contentType
      ? (contentIdFromKey(contentType.definition.idStrategy, key) ?? key)
      : NUMERIC_KEY.test(key)
        ? Number(key)
        : key;
};

export const searchItemIdFromKey = (
  contentTypes: readonly RegisteredContentType[],
  itemType: string,
  key: string,
): ContentId => parseItemKey(contentTypes, itemType)(key);

export interface SearchHitAuthor {
  avatarColor: string;
  avatarUrl: null | string;
  id: number;
  name: string;
  nameCode: string;
  /** Public role styling for timeline bylines. Older adapters may omit it. */
  role?: { color: null | string; prefix: null | string };
}

export interface SearchHitImage {
  height?: number;
  url: string;
  width?: number;
}

export type SearchSuggestionResult = Omit<SearchSuggestion, "imageId"> & {
  image: null | SearchHitImage;
};

export interface SearchHit {
  author: null | SearchHitAuthor;
  authorId: null | number;
  authorIds: number[];
  authors: SearchHitAuthor[];
  containerId: null | number;
  containerType: null | string;
  content: string;
  createdAt: Date;
  id: number;
  image: null | SearchHitImage;
  imageId: null | number;
  isHidden: boolean;
  isPublic: boolean;
  itemId: ContentId;
  itemType: string;
  languageCode: string;
  metadata: Record<string, unknown>;
  pluginId: string;
  score: null | number;
  /** The record's current active tags; filled in by {@link SearchModel}. */
  tags?: ContentTagSummary[];
  title: string;
  url: null | string;
}

export interface SearchPageInfo {
  count: number;
  endCursor: null | number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
  startCursor: null | number;
  totalCount: number;
}

export interface SearchResult {
  edges: SearchHit[];
  pageInfo: SearchPageInfo;
}

export interface SearchProviderCapabilities {
  authorBoost: boolean;
  canonicalStorage?: boolean;
  facets: boolean;
  languageScopedDelete?: boolean;
  /**
   * `search` and `countByType` honour `SearchQueryParams.tagIds` (every id
   * required) and the provider stores `tagIds`/`tagLabels` from indexed
   * documents. Without it a tag-filtered query is answered by the Postgres
   * adapter over the canonical table, so tags are never silently ignored.
   */
  tagFilters?: boolean;
  timeDecay: boolean;
}

export interface SearchIndexerPage {
  documents: SearchDocument[];
  /** Source rows this page read. `0` means the source is exhausted. */
  itemsRead: number;
}

export type LegacySearchIndexerPage = SearchDocument[];

export type SearchIndexerLoadResult =
  | LegacySearchIndexerPage
  | SearchIndexerPage;

/**
 * Rebuilds one item type's search documents from its source, page by page,
 * when an admin reindexes it. Register it on a module's (or the plugin's)
 * `searchIndexers`; live writes keep the index current in between with
 * `c.get("search").index()` and `.delete()`.
 *
 * Content types with `search` enabled get one from the Content Engine; write
 * one only for data of your own.
 */
export interface SearchIndexer {
  // Total number of source items available to index for this type. Powers the
  // admin coverage report (indexed vs. total). Omit when the source count is
  // unknown or expensive; coverage then falls back to the indexed count (100%).
  count?: (c: Context) => Promise<number>;
  /** The collection this indexer owns. Two indexers for one item type fail at startup. */
  itemType: string;
  /**
   * Reads up to `limit` source rows starting at `offset` and returns their
   * documents, plus how many source rows it read; `itemsRead: 0` ends the
   * rebuild. The rebuild clears the item type first.
   */
  load: (
    c: Context,
    offset: number,
    limit: number,
  ) => Promise<SearchIndexerLoadResult>;
}

export const searchDocumentOwner = (
  pluginId: null | string | undefined,
): string | undefined => {
  const trimmed = pluginId?.trim();

  return trimmed === "" ? undefined : trimmed;
};

export const normalizeSearchIndexerPage = (
  result: SearchIndexerLoadResult,
  requestedLimit: number,
): SearchIndexerPage => {
  if (!Array.isArray(result)) return result;

  return {
    documents: result,
    itemsRead: result.length === 0 ? 0 : requestedLimit,
  };
};

export interface SearchIndexerConfig extends SearchIndexer {
  pluginId: string;
}

export const validateSearchIndexers = (
  indexers: readonly SearchIndexerConfig[],
): SearchIndexerConfig[] => {
  const seen = new Map<string, string>();

  for (const indexer of indexers) {
    const owner = seen.get(indexer.itemType);
    if (owner !== undefined) {
      throw new Error(
        `[Search] Duplicate search indexer for item type "${indexer.itemType}": registered by both "${owner}" and "${indexer.pluginId}". An item type may only be indexed by one indexer.`,
      );
    }

    seen.set(indexer.itemType, indexer.pluginId);
  }

  return [...indexers];
};

export const assertSearchProviderCapabilities = (
  provider: SearchProviderApiPlugin,
  {
    localizedSearchContentTypes,
  }: {
    /** Ids of content types indexed once per translation. */
    localizedSearchContentTypes: readonly string[];
  },
): void => {
  if (localizedSearchContentTypes.length === 0) return;
  if (provider.capabilities?.languageScopedDelete === true) return;

  throw new Error(
    `[Search] The "${provider.name}" search provider does not support language-scoped deletion, but ${localizedSearchContentTypes.length === 1 ? "the content type" : "the content types"} ${localizedSearchContentTypes
      .map(id => `"${id}"`)
      .join(
        ", ",
      )} ${localizedSearchContentTypes.length === 1 ? "is" : "are"} localized and searchable - each publishes one search document per translation. Taking one translation down must remove one document, and a provider that ignores the "languageCode" argument of "delete" would remove every language instead. Declare "capabilities: { languageScopedDelete: true }" on the provider once its "delete" honours that argument, or turn "search" off for ${localizedSearchContentTypes.length === 1 ? "that content type" : "those content types"}.`,
  );
};

/** Some documents of a bulk write were refused; the rest were written. */
export class SearchDocumentsRejectedError extends Error {
  override name = "SearchDocumentsRejectedError";
}

/**
 * A pluggable search engine. The {@link SearchModel} owns the canonical
 * `core_search_index` table for every provider, so a provider that queries that
 * table directly (the bundled Postgres one) implements the mutation methods as
 * no-ops and only `search`. External engines (e.g. Elasticsearch) mirror the
 * mutations into their own store and answer `search` from it.
 */
export interface SearchProviderApiPlugin {
  /** Throws {@link SearchDocumentsRejectedError} when only some were refused. */
  bulkIndex: (c: Context, docs: SearchDocument[]) => Promise<void>;
  capabilities?: SearchProviderCapabilities;
  clear: (c: Context, itemType?: string) => Promise<void>;
  /**
   * How many documents the provider holds for one collection.
   *
   * Optional, and its absence is meaningful: a provider that cannot be counted
   * is reported as **unverified** rather than healthy, because "we did not look"
   * and "we looked and it was fine" are different answers and only one of them
   * is worth acting on.
   *
   * It must count rather than fetch - `_count` on Elasticsearch, `COUNT(*)` on a
   * table - and honour `languageCode` where the provider stores one document per
   * translation. Omitting the language means every language.
   */
  count?: (
    c: Context,
    args: { itemType: string; languageCode?: string },
  ) => Promise<number>;
  countByType?: (
    c: Context,
    params: SearchQueryParams,
  ) => Promise<Record<string, number>>;
  /**
   * Exact all-language document counts for diagnostics, including hidden and
   * private rows. Omit unknown collections and return an explicit zero for
   * empty ones. Separate from viewer-filtered search facets.
   */
  countCollections?: (
    c: Context,
    itemTypes: readonly string[],
  ) => Promise<ReadonlyMap<string, number>>;
  /**
   * Removes one item's documents.
   *
   * `languageCode` narrows it to a single language, for content that is indexed
   * once per translation: unpublishing the Polish copy of an article must not
   * take the English one out of the index. Omit it and every language goes, which
   * is what deleting the record itself means.
   *
   * Optional on the signature so a provider written before per-locale content
   * still compiles - but ignoring it is **not** silently tolerated. A provider
   * that honours it says so with
   * `capabilities: { languageScopedDelete: true }`, and an install that pairs one
   * that does not with a localized searchable content type refuses to boot. See
   * {@link assertSearchProviderCapabilities}.
   */
  // oxlint-disable-next-line typescript/method-signature-style
  delete(
    c: Context,
    itemType: string,
    itemId: ContentId,
    languageCode?: string,
  ): Promise<void>;
  /**
   * Removes many items of one type, in every language - what deleting a
   * container means for its children. Optional: without it, {@link SearchModel}
   * falls back to one `delete` per item.
   */
  deleteMany?: (
    c: Context,
    itemType: string,
    itemIds: ContentId[],
  ) => Promise<void>;
  index: (c: Context, doc: SearchDocument) => Promise<void>;
  name: string;
  ping?: (c: Context) => Promise<boolean>;
  search: (c: Context, params: SearchQueryParams) => Promise<SearchResult>;
}

/**
 * The provider that answers a query: `provider`, unless the query filters by
 * tags and the provider does not declare `capabilities.tagFilters` - then the
 * `fallback` (the Postgres adapter over the canonical table). A tag filter is
 * never dropped, which would answer a broader question than the one asked.
 */
export const searchQueryProvider = (
  provider: SearchProviderApiPlugin,
  params: Pick<SearchQueryParams, "tagIds">,
  fallback: () => SearchProviderApiPlugin,
): SearchProviderApiPlugin =>
  !params.tagIds?.length || provider.capabilities?.tagFilters
    ? provider
    : fallback();

/** The authorized URL of a private image a hit shows, or `null`. */
const searchPrivateImageUrl = (
  c: Context,
  edge: { itemId?: ContentId; itemType?: string },
  fileId: number,
): null | string => {
  if (edge.itemId === undefined || edge.itemType === undefined) return null;
  const entry = c
    .get("core")
    ?.contentModels?.find(
      candidate => candidate.model.definition.id === edge.itemType,
    );
  if (!entry?.model.definition.publicApi.enabled) return null;

  return contentProtectedFileUrl({
    fileId,
    itemId: edge.itemId,
    pluginId: entry.pluginId,
    publicPath: entry.model.definition.publicApi.path,
  });
};

const toRow = (doc: SearchDocument, stemmingLocale: string) => ({
  stemmingLocale,
  pluginId: doc.pluginId ?? "core",
  itemType: doc.itemType,
  itemId: contentIdKey(doc.itemId),
  languageCode: doc.languageCode ?? "",
  authorIds: [...new Set(doc.authorIds ?? [])],
  title: doc.title,
  content: doc.content,
  containerType: doc.containerType ?? null,
  containerId: doc.containerId ?? null,
  accessScopes: [...new Set(doc.accessScopes ?? [])],
  tagIds: [...new Set(doc.tagIds ?? [])],
  tagLabels: [...new Set(doc.tagLabels ?? [])].join(" "),
  url: doc.url ?? null,
  isPublic: doc.isPublic ?? true,
  isHidden: doc.isHidden ?? false,
  imageId: doc.imageId ?? null,
  metadata: doc.metadata ?? {},
  createdAt: doc.createdAt,
  updatedAt: doc.updatedAt ?? null,
  indexedAt: new Date(),
});

/**
 * The search index, read in a route as `c.get("search")`.
 *
 * Every write goes to the canonical `core_search_index` table and is mirrored
 * to the configured search adapter (Postgres by default), which answers
 * queries.
 */
export class SearchModel {
  constructor(c: Context) {
    this.c = c;
  }

  protected readonly c: Context;

  private async authorsById(ids: number[]) {
    const rows = await this.c
      .get("db")
      .select({
        ...authorColumns,
        roleColor: core_roles.color,
        rolePrefix: core_roles.prefix,
      })
      .from(core_users)
      .leftJoin(core_roles, eq(core_roles.id, core_users.roleId))
      .leftJoin(authorAvatarFile, eq(authorAvatarFile.id, core_users.avatarId))
      .where(inArray(core_users.id, ids));
    return new Map(
      rows.map(({ roleColor, rolePrefix, ...row }) => [
        row.id,
        toAuthor(this.c, {
          ...row,
          role: { color: roleColor, prefix: rolePrefix },
        }),
      ]),
    );
  }

  private async hydrateAuthors(edges: SearchHit[]): Promise<SearchHit[]> {
    const idsOf = (edge: SearchHit): number[] =>
      edge.authorIds.length > 0
        ? edge.authorIds
        : edge.authorId
          ? [edge.authorId]
          : [];
    const wanted = [...new Set(edges.flatMap(idsOf))];
    if (wanted.length === 0) {
      return edges.map(edge => ({ ...edge, authorIds: [], authors: [] }));
    }

    const byId = await this.authorsById(wanted);

    return edges.map(edge => {
      const authorIds = idsOf(edge);
      const authors = authorIds.flatMap(id => byId.get(id) ?? []);

      return {
        ...edge,
        author: edge.author ?? authors[0] ?? null,
        authorIds,
        authors,
      };
    });
  }

  private async hydrateImages<
    T extends { imageId: null | number; itemId?: ContentId; itemType?: string },
  >(edges: T[]): Promise<(T & { image: null | SearchHitImage })[]> {
    const wanted = [
      ...new Set(
        edges.flatMap(edge => (edge.imageId === null ? [] : [edge.imageId])),
      ),
    ];
    if (wanted.length === 0) {
      return edges.map(edge => ({ ...edge, image: null }));
    }

    const rows = await this.c
      .get("db")
      .select({
        id: core_files.id,
        key: core_files.key,
        metadata: core_files.metadata,
        mimeType: core_files.mimeType,
        visibility: core_files.visibility,
      })
      .from(core_files)
      .where(inArray(core_files.id, wanted));

    const byId = new Map(rows.map(row => [row.id, row]));
    // A private image is shown through its record's authorized route - the
    // hit was already checked against the reader's access, and the route
    // checks again for every request.
    const imageOf = (edge: T): null | SearchHitImage => {
      const row = edge.imageId === null ? undefined : byId.get(edge.imageId);
      if (!row?.mimeType?.startsWith("image/")) return null;
      const url =
        row.visibility === "private"
          ? searchPrivateImageUrl(this.c, edge, row.id)
          : storageUrlOf(this.c, row.key);
      if (!url) return null;
      const dimensions = parseImageDimensions(row.metadata);

      return {
        url,
        ...(dimensions
          ? { height: dimensions.height, width: dimensions.width }
          : {}),
      };
    };

    return edges.map(edge => ({ ...edge, image: imageOf(edge) }));
  }

  private async newCommentParent(
    doc: SearchDocument,
  ): Promise<null | { itemId: string; itemType: string }> {
    if (doc.isPublic === false) return null;
    if (doc.containerType === undefined || doc.containerId === undefined) {
      return null;
    }

    const parentType = doc.containerType;
    const isIndexedContent = (this.c.get("core")?.contentTypes ?? []).some(
      ({ definition }) =>
        definition.id === parentType && definition.search.enabled,
    );
    if (!isIndexedContent) return null;
    if (await this.isListed(doc.itemType, contentIdKey(doc.itemId))) {
      return null;
    }

    return { itemId: contentIdKey(doc.containerId), itemType: parentType };
  }

  /** Documents as they are stored: plain text, owned, scoped and tagged. */
  private async prepare(docs: SearchDocument[]): Promise<SearchDocument[]> {
    return await withContentSearchTags(
      this.c,
      await withContentSearchAccessScopes(
        this.c,
        docs.map(doc =>
          this.resolveOwner({ ...doc, content: stripHtml(doc.content) }),
        ),
      ),
    );
  }

  private provider(): SearchProviderApiPlugin {
    return this.c.get("core").search.adapter;
  }

  /** {@link searchQueryProvider} with the configured provider. */
  private queryProvider(params: SearchQueryParams): SearchProviderApiPlugin {
    return searchQueryProvider(this.provider(), params, PostgresSearchAdapter);
  }

  /**
   * Fills in the document's owner, once, for every write path.
   *
   * The request's plugin is only a *fallback*: it is the owner when a mutation
   * route indexes its own content, and it is `@vitnode/core` during a rebuild,
   * which runs inside the core cron request. So an explicit `pluginId` always
   * wins - that is how a rebuild reproduces the same ownership a live write
   * produced. Resolving it here rather than in each adapter is what keeps the
   * canonical row and the mirrored document from disagreeing.
   */
  private resolveOwner(doc: SearchDocument): SearchDocument {
    return {
      ...doc,
      pluginId:
        searchDocumentOwner(doc.pluginId) ?? this.c.get("plugin")?.id ?? "core",
    };
  }

  /**
   * Reads the stored documents of `items`, passes them through `stamp`, and
   * writes back the ones `isStale` flags, in the canonical table and the
   * provider. Returns how many documents changed.
   */
  private async restampIndexed(
    items: readonly { itemId: ContentId; itemType: string }[],
    stamp: (docs: SearchDocument[]) => Promise<SearchDocument[]>,
    isStale: (
      row: typeof core_search_index.$inferSelect,
      doc: SearchDocument,
    ) => boolean,
  ): Promise<number> {
    if (items.length === 0) return 0;

    const db = this.c.get("db");
    const byType = new Map<string, Set<string>>();
    for (const item of items) {
      const key = contentIdKey(item.itemId);
      const keys = byType.get(item.itemType);
      if (keys) keys.add(key);
      else byType.set(item.itemType, new Set([key]));
    }

    let changed = 0;
    for (const [itemType, keys] of byType) {
      // One type at a time: each writes its documents back in bulk.
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      const rows = await db
        .select()
        .from(core_search_index)
        .where(
          and(
            eq(core_search_index.itemType, itemType),
            inArray(core_search_index.itemId, [...keys]),
          ),
        );
      if (rows.length === 0) continue;

      const parse = parseItemKey(
        this.c.get("core")?.contentTypes ?? [],
        itemType,
      );
      const docs: SearchDocument[] = rows.map(row => ({
        accessScopes: row.accessScopes,
        authorIds: row.authorIds,
        containerId: row.containerId ?? undefined,
        containerType: row.containerType ?? undefined,
        content: row.content,
        createdAt: row.createdAt,
        imageId: row.imageId,
        isHidden: row.isHidden,
        isPublic: row.isPublic,
        itemId: parse(row.itemId),
        itemType: row.itemType,
        languageCode: row.languageCode,
        metadata: row.metadata,
        pluginId: row.pluginId,
        tagIds: row.tagIds,
        tagLabels: row.tagLabels === "" ? [] : [row.tagLabels],
        title: row.title,
        updatedAt: row.updatedAt ?? undefined,
        url: row.url ?? undefined,
      }));
      const stamped = await stamp(docs);
      const stale = stamped.filter((doc, index) => isStale(rows[index], doc));
      if (stale.length === 0) continue;

      changed += stale.length;
      await this.upsertRows(stale);
      await this.provider().bulkIndex(this.c, stale);
    }

    return changed;
  }

  /**
   * One multi-row upsert per chunk. A statement may not touch the same row
   * twice, so a batch that names one `(itemType, itemId, languageCode)` more
   * than once keeps the last copy - what writing them one by one would leave.
   */
  private async upsertRows(docs: SearchDocument[]): Promise<void> {
    const byKey = new Map<string, ReturnType<typeof toRow>>();
    const defaultLocale =
      this.c.get("core")?.i18n?.localeRouting?.defaultLocale ?? "en";
    for (const doc of docs) {
      const row = toRow(doc, defaultLocale);
      const key = JSON.stringify([row.itemType, row.itemId, row.languageCode]);
      byKey.delete(key);
      byKey.set(key, row);
    }
    const rows = [...byKey.values()];

    for (let start = 0; start < rows.length; start += BULK_UPSERT_CHUNK) {
      // Chunk by chunk, so a rebuild uses one connection.
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      await this.c
        .get("db")
        .insert(core_search_index)
        .values(rows.slice(start, start + BULK_UPSERT_CHUNK))
        .onConflictDoUpdate({
          target: [
            core_search_index.itemType,
            core_search_index.itemId,
            core_search_index.languageCode,
          ],
          set: {
            // Included so a rebuild corrects the owner of a row written before
            // the indexer declared one, rather than leaving the first writer's
            // guess.
            stemmingLocale: sql`excluded."stemmingLocale"`,
            pluginId: sql`excluded."pluginId"`,
            authorIds: sql`excluded."authorIds"`,
            title: sql`excluded."title"`,
            content: sql`excluded."content"`,
            containerType: sql`excluded."containerType"`,
            containerId: sql`excluded."containerId"`,
            accessScopes: sql`excluded."accessScopes"`,
            tagIds: sql`excluded."tagIds"`,
            tagLabels: sql`excluded."tagLabels"`,
            url: sql`excluded."url"`,
            isPublic: sql`excluded."isPublic"`,
            isHidden: sql`excluded."isHidden"`,
            imageId: sql`excluded."imageId"`,
            metadata: sql`excluded."metadata"`,
            createdAt: sql`excluded."createdAt"`,
            updatedAt: sql`excluded."updatedAt"`,
            indexedAt: sql`excluded."indexedAt"`,
          },
        });
    }
  }

  /** The suggestions the viewer may read now; stale ones are re-stamped. */
  private async verified<T extends { itemId: string; itemType: string }>(
    items: T[],
  ): Promise<T[]> {
    const { dropped, kept } = await verifyContentSearchHits(this.c, items);
    if (dropped.length > 0) {
      const contentTypes = this.c.get("core")?.contentTypes ?? [];
      await this.refreshAccessScopes(
        dropped.map(item => ({
          itemId: searchItemIdFromKey(contentTypes, item.itemType, item.itemId),
          itemType: item.itemType,
        })),
      ).catch(() => 0);
    }

    return kept;
  }

  /** The viewer's access filter, unless the caller is a staff route that skips it. */
  private async withAccess(
    params: SearchQueryParams,
  ): Promise<SearchQueryParams> {
    // Only this model sets the filter: whatever a caller passed is dropped.
    const { accessScopes: _ignored, skipAccess, ...rest } = params;
    if (skipAccess) return rest;
    const accessScopes = await contentSearchAllowedScopes(this.c);

    return accessScopes ? { ...rest, accessScopes } : rest;
  }

  private withFallbacks(params: SearchQueryParams): SearchQueryParams {
    const languageFallbacks = params.languageCode
      ? searchLanguageFallbacks(
          this.c.get("core").contentTypes,
          params.languageCode,
        )
      : [];

    return languageFallbacks.length > 0
      ? { ...params, languageFallbacks }
      : params;
  }

  private async withSuggestionImages(
    suggestions: SearchSuggestion[],
  ): Promise<SearchSuggestionResult[]> {
    const hydrated = await this.hydrateImages(suggestions);

    return hydrated.map(({ imageId: _imageId, ...suggestion }) => suggestion);
  }

  async authors({
    limit,
    term,
  }: {
    limit: number;
    term?: string;
  }): Promise<SearchHitAuthor[]> {
    const db = this.c.get("db");
    // Only authors credited on what this viewer may read: a member who only
    // writes in a restricted scope is not listed for anybody outside it.
    const allowedScopes = await contentSearchAllowedScopes(this.c);
    const listed = and(
      eq(core_search_index.isPublic, true),
      eq(core_search_index.isHidden, false),
      allowedScopes
        ? sql`${core_search_index.accessScopes} <@ ${sql.param(allowedScopes)}::text[]`
        : undefined,
    );
    if (term) {
      const rows = await db
        .select(authorColumns)
        .from(core_users)
        .leftJoin(
          authorAvatarFile,
          eq(authorAvatarFile.id, core_users.avatarId),
        )
        .where(
          and(
            ilike(core_users.name, containsLikePattern(term)),
            exists(
              db
                .select({ id: core_search_index.id })
                .from(core_search_index)
                .where(
                  and(
                    listed,
                    sql`${core_search_index.authorIds} @> ARRAY[${core_users.id}]::integer[]`,
                  ),
                ),
            ),
          ),
        )
        .orderBy(asc(core_users.name))
        .limit(limit);

      return rows.map(row => toAuthor(this.c, row));
    }

    const loadTopAuthors = async () => {
      const activity = db
        .select({
          authorId: sql<number>`unnest(${core_search_index.authorIds})`.as(
            "author_id",
          ),
        })
        .from(core_search_index)
        .where(listed)
        .as("activity");
      const top = await db
        .select({ authorId: activity.authorId, total: count() })
        .from(activity)
        .groupBy(activity.authorId)
        .orderBy(desc(count()), asc(activity.authorId))
        .limit(limit);

      return top.map(row => row.authorId);
    };
    // The shared cache only holds the list everybody gets; a restricted
    // viewer's own list is read fresh.
    const topAuthorIds = allowedScopes
      ? await loadTopAuthors()
      : await this.c
          .get("cache")
          .entry(searchTopAuthorsCache, limit)
          .remember(loadTopAuthors);
    if (topAuthorIds.length === 0) return [];

    const byId = await this.authorsById(topAuthorIds);
    return topAuthorIds.flatMap(id => byId.get(id) ?? []);
  }

  /** {@link SearchModel.index} for many documents at once. */
  async bulkIndex(docs: SearchDocument[]): Promise<void> {
    const clean = await this.prepare(docs);

    await this.upsertRows(clean);
    await this.provider().bulkIndex(this.c, clean);
  }

  /** Removes every document of one item type, or of all of them when omitted. */
  async clear(itemType?: string): Promise<void> {
    await this.c
      .get("db")
      .delete(core_search_index)
      .where(itemType ? eq(core_search_index.itemType, itemType) : undefined);

    await this.provider().clear(this.c, itemType);
  }

  /**
   * Profile totals and browse facets share one pass over the canonical index.
   * Check the current container flags at read time, so editing a forum never
   * needs a reindex. Replies carry the same access token as their topic.
   */
  async profileCounts(params: SearchQueryParams) {
    const scoped = this.withFallbacks(await this.withAccess(params));
    const excluded = sql`array(select ${containers.definitionId} || ':' || ${containers.id}::text
      from ${containers} where ${containers.metadata} -> 'countInProfile' = 'false'::jsonb)`;
    const rows = await this.c
      .get("db")
      .select({
        itemType: core_search_index.itemType,
        total: count(),
        counted:
          sql<number>`count(*) filter (where not (${core_search_index.accessScopes} && ${excluded}))`.mapWith(
            Number,
          ),
      })
      .from(core_search_index)
      .where(searchIndexFilters(this.c, scoped))
      .groupBy(core_search_index.itemType);
    return {
      types: Object.fromEntries(rows.map(row => [row.itemType, row.total])),
      profileTypes: Object.fromEntries(
        rows.map(row => [row.itemType, row.counted]),
      ),
    };
  }

  async countByType(
    params: SearchQueryParams,
  ): Promise<null | Record<string, number>> {
    const provider = this.queryProvider(params);
    if (!provider.countByType) return null;

    return await provider.countByType(
      this.c,
      this.withFallbacks(await this.withAccess(params)),
    );
  }

  /**
   * Count mirrored documents without fetching them. Only the admin status
   * panel tolerates failed counts. Cron and queue failures must still surface.
   */
  async countCollections(
    itemTypes: readonly string[],
    { tolerateErrors = false } = {},
  ): Promise<ReadonlyMap<string, number>> {
    const provider = this.provider();
    const counts = new Map<string, number>();
    if (
      !itemTypes.length ||
      provider.capabilities?.canonicalStorage ||
      !(provider.count || provider.countCollections)
    )
      return counts;

    // Bound both the filter count per request and concurrent requests for
    // providers that can only count one collection at a time.
    const size = provider.countCollections ? 100 : 1;
    const batches = Array.from(
      { length: Math.ceil(itemTypes.length / size) },
      (_, i) => itemTypes.slice(i * size, (i + 1) * size),
    );
    await runWithConcurrency(
      batches,
      4,
      async batch => {
        try {
          if (provider.countCollections) {
            const result = await provider.countCollections(this.c, batch);
            for (const [type, count] of result) counts.set(type, count);
          } else {
            const itemType = batch[0];
            const count = await this.countDocuments({ itemType });
            if (count !== null) counts.set(itemType, count);
          }
        } catch (error) {
          if (!tolerateErrors) throw error;
        }
      },
      "stop-on-error",
    );

    return counts;
  }

  /**
   * How many documents the **provider** holds, or `null` when it cannot say.
   *
   * `null` is not zero and not healthy: it means the provider offers no
   * diagnostics, and a caller has to report that as unverified rather than
   * turning an absence of evidence into a clean bill of health.
   */
  async countDocuments(args: {
    itemType: string;
    languageCode?: string;
  }): Promise<null | number> {
    const provider = this.provider();
    if (!provider.count) return null;

    return await provider.count(this.c, args);
  }

  /**
   * Removes one item from the index, in one language or in all of them.
   *
   * `languageCode` is the whole point of the overload: multi-language content is
   * one row per `(itemType, itemId, languageCode)`, so taking the Polish
   * translation down must leave the English document exactly where it is.
   * Omitting it removes every language, which is what deleting the record means.
   */
  async delete(
    itemType: string,
    itemId: ContentId,
    languageCode?: string,
  ): Promise<void> {
    await this.c
      .get("db")
      .delete(core_search_index)
      .where(
        and(
          eq(core_search_index.itemType, itemType),
          eq(core_search_index.itemId, contentIdKey(itemId)),
          languageCode === undefined
            ? undefined
            : eq(core_search_index.languageCode, languageCode),
        ),
      );

    if (languageCode === undefined) {
      await deleteSearchPopularity(this.c, {
        itemId: contentIdKey(itemId),
        itemType,
      });
    }

    await this.provider().delete(this.c, itemType, itemId, languageCode);
  }

  async deleteByContainer({
    containerId,
    containerType,
    itemType,
  }: {
    containerId: number;
    containerType: string;
    itemType: string;
  }): Promise<void> {
    const db = this.c.get("db");
    const contentTypes = this.c.get("core")?.contentTypes ?? [];
    const parse = parseItemKey(contentTypes, itemType);
    let after: string | undefined;
    for (;;) {
      const index = core_search_index;
      const rows = await db
        .selectDistinct({ itemId: index.itemId })
        .from(index)
        .where(
          and(
            eq(index.itemType, itemType),
            eq(index.containerType, containerType),
            eq(index.containerId, containerId),
            after === undefined ? undefined : gt(index.itemId, after),
          ),
        )
        .orderBy(asc(index.itemId))
        .limit(BULK_UPSERT_CHUNK);
      if (!rows.length) break;
      const keys = rows.map(row => row.itemId);
      const ids = keys.map(parse);
      const provider = this.provider();
      if (provider.deleteMany) await provider.deleteMany(this.c, itemType, ids);
      else {
        await runWithConcurrency(
          ids,
          4,
          async id => {
            await provider.delete(this.c, itemType, id);
          },
          "stop-on-error",
        );
      }
      // Delete all languages and popularity together after the provider.
      // A failure leaves this page discoverable for the retry.
      await db.transaction(async tx => {
        const remove = (table: typeof core_search_popularity | typeof index) =>
          tx
            .delete(table)
            .where(
              and(eq(table.itemType, itemType), inArray(table.itemId, keys)),
            );
        await Promise.all([remove(index), remove(core_search_popularity)]);
      });
      if (rows.length < BULK_UPSERT_CHUNK) break;
      after = keys[keys.length - 1];
    }
  }

  /**
   * Adds or replaces one document. Canonical projection lives in
   * `core_search_index`; the provider mirrors it.
   */
  async index(doc: SearchDocument): Promise<void> {
    const [clean] = await this.prepare([doc]);
    const commentParent = await this.newCommentParent(clean);

    await this.upsertRows([clean]);
    await this.provider().index(this.c, clean);

    if (commentParent) {
      await recordSearchPopularity(this.c, {
        ...commentParent,
        signal: "comment",
      });
    }
  }

  /**
   * Whether the active provider's store is the canonical table itself.
   *
   * Diagnostics ask this before counting twice - see
   * {@link SearchProviderCapabilities.canonicalStorage}.
   */
  isCanonicalStorage(): boolean {
    return this.provider().capabilities?.canonicalStorage === true;
  }

  /** Whether the item has a public document in the index. */
  async isListed(itemType: string, itemId: string): Promise<boolean> {
    const [row] = await this.c
      .get("db")
      .select({ id: core_search_index.id })
      .from(core_search_index)
      .where(
        and(
          eq(core_search_index.itemType, itemType),
          eq(core_search_index.itemId, itemId),
          eq(core_search_index.isPublic, true),
        ),
      )
      .limit(1);

    return row !== undefined;
  }

  name(): string {
    return this.provider().name;
  }

  async ping(): Promise<boolean> {
    const provider = this.provider();

    return provider.ping ? provider.ping(this.c) : true;
  }

  async popular({
    languageCode,
    limit,
  }: {
    languageCode?: string;
    limit: number;
  }): Promise<SearchSuggestionResult[]> {
    const params = await this.withAccess({
      includePrivate: false,
      languageCode,
    });
    const items = await canonicalPopularSearchItems(this.c, {
      limit,
      params: this.withFallbacks(params),
    });

    return await this.withSuggestionImages(await this.verified(items));
  }

  async recordPopularity({
    itemId,
    itemType,
    signal,
  }: {
    itemId: string;
    itemType: string;
    signal: SearchPopularitySignal;
  }): Promise<void> {
    await recordSearchPopularity(this.c, { itemId, itemType, signal });
  }

  /**
   * Re-stamps the access scopes of indexed items from the content tables, in
   * the canonical table and the provider - after a search found an item whose
   * stored scopes no longer match, or from the reconciliation job.
   */
  async refreshAccessScopes(
    items: readonly { itemId: ContentId; itemType: string }[],
  ): Promise<number> {
    return await this.restampIndexed(
      items,
      async docs => await withContentSearchAccessScopes(this.c, docs),
      (row, doc) => {
        const previous = row.accessScopes ?? [];
        const next = doc.accessScopes ?? [];
        if (previous.length !== next.length) return true;
        if (previous.every((value, i) => value === next[i])) return false;
        const sorted = [...next].sort();
        return [...previous].sort().some((value, i) => value !== sorted[i]);
      },
    );
  }

  /**
   * Re-stamps the tags of indexed items from the tag table, in the canonical
   * table and the provider - after a tag was renamed, archived, restored or
   * merged, or a search found a hit whose stored tags were stale. Reads the
   * stored documents rather than the content, so it needs no content model.
   * Returns how many documents changed.
   */
  async refreshTags(
    items: readonly { itemId: ContentId; itemType: string }[],
  ): Promise<number> {
    return await this.restampIndexed(
      items,
      async docs =>
        await withContentSearchTags(
          this.c,
          docs.map(({ tagIds: _ids, tagLabels: _labels, ...doc }) => doc),
        ),
      (row, doc) => {
        const ids = doc.tagIds ?? [];

        return (
          row.tagIds.length !== ids.length ||
          row.tagIds.some((id, i) => id !== ids[i]) ||
          row.tagLabels !== (doc.tagLabels ?? []).join(" ")
        );
      },
    );
  }

  /** Runs a query on the search adapter and attaches each hit's authors and image. */
  async search(params: SearchQueryParams): Promise<SearchResult> {
    const scoped = await this.withAccess(params);
    const result = await this.queryProvider(params).search(
      this.c,
      this.withFallbacks(scoped),
    );

    // The index filtered by the scopes it remembers; the content tables decide.
    // A hit that fails here was indexed before its record moved or a rule
    // changed: it is never returned, its scopes are stamped again, and the
    // total no longer counts it. Counts are therefore an upper bound only
    // while such stale entries exist - they never include a hit this viewer
    // was shown.
    const { dropped, kept: readable } = params.skipAccess
      ? { dropped: [], kept: result.edges }
      : await verifyContentSearchHits(this.c, result.edges);
    if (dropped.length > 0) {
      await this.refreshAccessScopes(dropped).catch(() => 0);
    }

    // The hit's tags as they are now, not as they were indexed. A hit that no
    // longer carries every requested tag (renamed, archived or removed since)
    // is dropped like an access-stale one, and its document re-stamped.
    const currentTags = await currentSearchHitTags(this.c, readable);
    const required = params.tagIds ?? [];
    const staleTags: SearchHit[] = [];
    const kept: SearchHit[] = [];
    readable.forEach((edge, index) => {
      const tags = currentTags[index] ?? [];
      if (required.every(id => tags.some(tag => tag.id === id))) {
        kept.push({ ...edge, tags });
      } else {
        staleTags.push(edge);
      }
    });
    if (staleTags.length > 0) {
      await this.refreshTags(staleTags).catch(() => 0);
    }

    const removed = dropped.length + staleTags.length;
    const pageInfo =
      removed > 0
        ? {
            ...result.pageInfo,
            count: kept.length,
            totalCount: Math.max(
              kept.length,
              result.pageInfo.totalCount - removed,
            ),
          }
        : result.pageInfo;

    const [withAuthors, withImages] = await Promise.all([
      this.hydrateAuthors(kept),
      this.hydrateImages(kept),
    ]);

    return {
      edges: withAuthors.map((edge, index) => ({
        ...edge,
        image: withImages[index]?.image ?? null,
      })),
      pageInfo,
    };
  }

  async suggest({
    limit,
    term,
    ...params
  }: Omit<SearchQueryParams, "term"> & {
    limit: number;
    term: string;
  }): Promise<SearchSuggestionResult[]> {
    const items = await canonicalSearchSuggestions(this.c, {
      limit,
      params: this.withFallbacks(await this.withAccess(params)),
      term,
    });

    return await this.withSuggestionImages(await this.verified(items));
  }

  /**
   * Tags used on records this viewer may read, with the count they can read -
   * for the suggestions' Tags group and the results screen's tag filter.
   */
  async tagSuggestions({
    limit,
    term,
    ...params
  }: Omit<SearchQueryParams, "term"> & {
    limit: number;
    term?: string;
  }): Promise<SearchTagSuggestion[]> {
    return await searchTagSuggestions(this.c, {
      limit,
      params: this.withFallbacks(await this.withAccess(params)),
      term,
    });
  }
}
