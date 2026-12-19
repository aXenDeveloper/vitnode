import type { QueryClient } from "@tanstack/react-query";
import type { ContentBookmarkErrorCode } from "@vitnode/api/content/bookmarks-const";

import { queryOptions } from "@tanstack/react-query";
import { CONTENT_BOOKMARKS_STATE_MAX_IDS } from "@vitnode/api/content/bookmarks-const";

import { fetcher } from "@/tanstack/fetcher";

/**
 * Every bookmark query. Private per viewer: each key carries the viewer's id,
 * and signing in or out clears them with every other viewer-specific query.
 */
export const CONTENT_BOOKMARK_QUERY_ROOT = ["content-bookmarks"] as const;

/** Whether one record is in the viewer's bookmarks, and since when. */
export interface ContentBookmarkItemState {
  /** ISO time of the save, or `null` while not saved. */
  savedAt: null | string;
}

/** The cache key of the viewer's bookmark of one record. Universal. */
export const contentBookmarkItemKey = (
  userId: number,
  contentTypeId: string,
  itemId: number | string,
) =>
  [
    ...CONTENT_BOOKMARK_QUERY_ROOT,
    userId,
    "item",
    contentTypeId,
    String(itemId),
  ] as const;

/** The cache key prefix of the viewer's Bookmarks list, every filter. Universal. */
export const contentBookmarksListRoot = (userId: number) =>
  [...CONTENT_BOOKMARK_QUERY_ROOT, userId, "list"] as const;

/** Thrown for a bookmark request the API refused. */
export class ContentBookmarkRequestError extends Error {
  constructor(status: number, code?: ContentBookmarkErrorCode) {
    super(`Bookmark request failed with ${status}.`);
    this.name = "ContentBookmarkRequestError";
    this.status = status;
    this.code = code;
  }

  readonly code: ContentBookmarkErrorCode | undefined;
  readonly status: number;
}

interface PendingState {
  ids: Set<string>;
  waiters: {
    id: string;
    reject: (error: unknown) => void;
    resolve: (state: ContentBookmarkItemState) => void;
  }[];
}

const pending = new Map<string, PendingState>();

const flush = async (contentTypeId: string, batch: PendingState) => {
  const ids = [...batch.ids];
  try {
    const saved = new Map<string, string>();
    for (
      let start = 0;
      start < ids.length;
      start += CONTENT_BOOKMARKS_STATE_MAX_IDS
    ) {
      const res = await fetcher({
        plugin: "@vitnode/core",
        method: "get",
        module: "content",
        path: "/bookmarks/state",
        args: {
          query: {
            contentTypeId,
            ids: ids
              .slice(start, start + CONTENT_BOOKMARKS_STATE_MAX_IDS)
              .join(","),
          },
        },
      });
      if (!res.ok) throw new ContentBookmarkRequestError(res.status);
      // The typed route's own response; read without a schema library, so
      // every page with a Save button stays light.
      const { items } = await res.json();
      for (const item of items) {
        saved.set(item.id, new Date(item.savedAt).toISOString());
      }
    }
    for (const waiter of batch.waiters) {
      waiter.resolve({ savedAt: saved.get(waiter.id) ?? null });
    }
  } catch (error) {
    for (const waiter of batch.waiters) waiter.reject(error);
  }
};

/**
 * Reads one record's bookmark state, coalescing every read of the same
 * viewer and content type made in the same tick into one
 * `GET /bookmarks/state` (100 ids a request): a page of cards asks once.
 * Identical targets share one id. Browser-only in practice: state is never
 * rendered on the server.
 */
export const loadContentBookmarkState = async ({
  contentTypeId,
  itemId,
  userId,
}: {
  contentTypeId: string;
  itemId: number | string;
  userId: number;
}): Promise<ContentBookmarkItemState> => {
  const batchKey = `${userId}\u0000${contentTypeId}`;
  let batch = pending.get(batchKey);
  if (!batch) {
    const created: PendingState = { ids: new Set(), waiters: [] };
    batch = created;
    pending.set(batchKey, created);
    setTimeout(() => {
      pending.delete(batchKey);
      void flush(contentTypeId, created);
    }, 0);
  }
  const id = String(itemId);
  batch.ids.add(id);

  return await new Promise((resolve, reject) => {
    batch.waiters.push({ id, reject, resolve });
  });
};

/**
 * The viewer's bookmark of one record. Never warm it in a shared loader: it
 * belongs to one viewer. Universal.
 */
export const contentBookmarkStateQueryOptions = ({
  contentTypeId,
  itemId,
  userId,
}: {
  contentTypeId: string;
  itemId: number | string;
  userId: number;
}) =>
  queryOptions({
    queryFn: async () =>
      await loadContentBookmarkState({ contentTypeId, itemId, userId }),
    queryKey: contentBookmarkItemKey(userId, contentTypeId, itemId),
    staleTime: 60_000,
  });

/**
 * Saves or removes one bookmark. Resolves with the new state, or throws
 * {@link ContentBookmarkRequestError} (`unavailable` for a record the viewer
 * cannot bookmark, `limit_reached` for a full list).
 */
export const writeContentBookmark = async ({
  contentTypeId,
  itemId,
  locale,
  saved,
}: {
  contentTypeId: string;
  itemId: number | string;
  locale?: string;
  saved: boolean;
}): Promise<ContentBookmarkItemState> => {
  if (!saved) {
    const res = await fetcher({
      plugin: "@vitnode/core",
      method: "delete",
      module: "content",
      path: "/bookmarks",
      args: { query: { contentTypeId, itemId: String(itemId) } },
    });
    if (!res.ok) throw new ContentBookmarkRequestError(res.status);

    return { savedAt: null };
  }

  const res = await fetcher({
    plugin: "@vitnode/core",
    method: "put",
    module: "content",
    path: "/bookmarks",
    args: { body: { contentTypeId, itemId, locale } },
  });
  if (!res.ok) {
    const body: unknown = await res.json().catch(() => null);
    const code =
      typeof body === "object" &&
      body !== null &&
      "error" in body &&
      (body.error === "unavailable" || body.error === "limit_reached")
        ? body.error
        : undefined;
    throw new ContentBookmarkRequestError(res.status, code);
  }
  const { savedAt } = (await res.json()) as { savedAt: string };

  return { savedAt: new Date(savedAt).toISOString() };
};

/**
 * Refreshes the viewer's Bookmarks list and every bookmark state - after
 * something changed what they may read, such as a moderator hiding a record.
 */
export const invalidateContentBookmarks = async (
  queryClient: QueryClient,
): Promise<void> => {
  await queryClient.invalidateQueries({
    queryKey: CONTENT_BOOKMARK_QUERY_ROOT,
  });
};
