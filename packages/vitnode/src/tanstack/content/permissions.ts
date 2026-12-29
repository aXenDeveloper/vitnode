import type {
  QueryClient,
  QueryKey,
  UseQueryResult,
} from "@tanstack/react-query";

import { hashKey, useQueries } from "@tanstack/react-query";
import { CONTENT_PUBLIC_MAX_PAGE_SIZE } from "@vitnode/api/content/const";
import React from "react";

import { OPERATIONAL_STALE_TIME } from "@/lib/query-freshness";

import { sessionQueryOptions, useSessionQuery } from "../auth/session-query";
import { isSharedRenderRequest } from "../prerender";

/**
 * What the current visitor may do with one record, as the Content Engine's
 * `GET /{publicApi.path}/permissions` route decides it.
 */
export interface ContentPermissions {
  /**
   * `POST /{id}/close` (or `/reopen` for a closed record) will work: a
   * moderator with `can_close`, or the author when a role allows closing own
   * content. Only on a content type with `close`.
   */
  canClose: boolean;
  /**
   * A new comment or reply under the record will be accepted: the access
   * rules allow it, and the record - or the thread root of a reply - is not
   * closed, unless the visitor is a moderator with `can_comment_closed`.
   */
  canComment: boolean;
  /**
   * The access rules let the visitor start another top-level record where this
   * one is filed. It says nothing about this record - `canEdit` does - nor
   * about signing in, publishing rules or approval.
   */
  canCreate: boolean;
  /** `POST /{id}/delete` will work: the author when a role allows it, or a moderator with `can_delete`. */
  canDelete: boolean;
  /** The edit page will open: the owner while allowed, or a moderator with `can_edit`. */
  canEdit: boolean;
  /**
   * `POST /{id}/hide` (or `/unhide` for a hidden record) will work: a
   * moderator with `can_hide`, or the author when a role allows it.
   */
  canHide: boolean;
  /**
   * `POST /{id}/move` will work for some destination: a moderator with
   * `can_move` where the record is (and, checked on the move, where it goes),
   * or staff with the AdminCP `can_move`. Only for a type with `move`.
   */
  canMove: boolean;
  /**
   * A reaction bar makes sense: `reactions` is on, the record is public and
   * not the visitor's - unless one of their roles allows reacting to own
   * content.
   * Guests get `true`; reacting asks them to sign in.
   */
  canReact: boolean;
  /**
   * A Report button makes sense: `reports` is on, the record is public and not
   * the visitor's - unless `reports.selfReport` lets authors report their own.
   */
  canReport: boolean;
  /**
   * A **Warn author** action makes sense: the visitor is a moderator with
   * `can_warn` for the record's scope and did not write it.
   */
  canWarn: boolean;
}

/** The permissions route's answer, as `fetch` returns it. */
export interface ContentPermissionsResponse<TId extends number | string> {
  items: (Omit<
    ContentPermissions,
    "canClose" | "canComment" | "canCreate" | "canMove" | "canReact" | "canWarn"
  > & {
    canClose?: boolean;
    canComment?: boolean;
    canCreate?: boolean;
    canMove?: boolean;
    canReact?: boolean;
    canWarn?: boolean;
    id: TId;
  })[];
}

const NO_PERMISSIONS: ContentPermissions = {
  canClose: false,
  canComment: false,
  canCreate: false,
  canDelete: false,
  canEdit: false,
  canHide: false,
  canMove: false,
  canReact: false,
  canReport: false,
  canWarn: false,
};

/** Batches in flight at once for one hook. */
const MAX_CONCURRENT_BATCHES = 3;

/**
 * `ids` without duplicates, in the order given, cut into batches the
 * permissions route accepts. Each batch is sorted, so the same records keep
 * the same query key, and appending ids leaves the earlier batches - and their
 * cached answers - alone.
 */
export const contentPermissionBatches = <TId extends number | string>(
  ids: readonly TId[],
  size: number = CONTENT_PUBLIC_MAX_PAGE_SIZE,
): TId[][] => {
  const seen = new Set<string>();
  const unique = ids.filter(id => {
    const key = String(id);
    if (seen.has(key)) return false;
    seen.add(key);

    return true;
  });
  const batches: TId[][] = [];
  for (let start = 0; start < unique.length; start += size) {
    batches.push(
      unique
        .slice(start, start + size)
        .sort((a, b) => String(a).localeCompare(String(b))),
    );
  }

  return batches;
};

// Keep even a partially filled batch subscribed while the list grows. The
// previous answer (including records the server omitted) stays under its
// original query key, so invalidating the list still refreshes every page.
const usePermissionBatches = <TId extends number | string>(
  ids: readonly TId[],
  scope: string,
) => {
  const [previous, setPrevious] = React.useState(() => ({
    batches: contentPermissionBatches(ids),
    scope,
  }));
  const remaining = new Set(ids.map(String));
  const retained =
    scope === previous.scope &&
    previous.batches.every(batch =>
      batch.every(id => remaining.delete(String(id))),
    );
  if (retained && remaining.size === 0) return previous.batches;

  // A different list, viewer, or removal starts a fresh partition. A pure
  // append (including a nested reply) only needs the newly encountered ids.
  const batches = retained
    ? [
        ...previous.batches,
        ...contentPermissionBatches(
          ids.filter(id => remaining.has(String(id))),
        ),
      ]
    : contentPermissionBatches(ids);
  setPrevious({ batches, scope });
  return batches;
};

/** Runs at most `max` tasks at once; the rest wait their turn in order. */
const createLimiter = (max: number) => {
  let active = 0;
  const waiting: (() => void)[] = [];

  return async <T>(task: () => Promise<T>): Promise<T> => {
    if (active < max) {
      active++;
    } else {
      // The finishing task hands its slot over, so `active` never exceeds `max`.
      await new Promise<void>(resolve => {
        waiting.push(resolve);
      });
    }

    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else active--;
    }
  };
};

const permissionsQueryKey = <TId extends number | string>(
  queryKey: QueryKey,
  batch: TId[],
  userId: null | number,
) => [...queryKey, "permissions", { ids: batch, userId }];

const combineBatches = <TId extends number | string>(
  results: UseQueryResult<ContentPermissionsResponse<TId>>[],
) => ({
  byId: new Map(
    results.flatMap(result =>
      (result.data?.items ?? []).map(item => [String(item.id), item] as const),
    ),
  ),
  isError: results.some(result => result.isError),
  isPending: results.some(result => result.isPending),
});

/**
 * Asks the Content Engine what the signed-in visitor may do with some records
 * - one detail page or a whole thread - so a page never compares author ids or
 * guesses moderator rights. Every answer starts with `can`, and a record not
 * answered yet, left out by the server or in a failed batch reads as all
 * `false`.
 *
 * Any number of `ids` works: duplicates are dropped and the rest go out in
 * batches of `CONTENT_PUBLIC_MAX_PAGE_SIZE` (50), the route's limit, at most
 * three at a time. "Load more" asks only for new ids, even after a short
 * page. Each batch stays fresh for 15 seconds unless invalidated earlier.
 *
 * Browser-only: it waits for the session, and the user id is part of every
 * query key, so a cached page still shows each visitor their own buttons and
 * signing in or out asks again. Write the `fetcher` call inline in `fetch`, so
 * the route stays typed. The `queryKey` prefix is the list's, so invalidating
 * the list after a write refreshes the permissions too.
 *
 * @example
 * ```tsx
 * import { useContentPermissions } from "@vitnode/core/tanstack/content";
 * import { fetcher } from "@vitnode/core/tanstack/fetcher";
 *
 * const permissions = useContentPermissions({
 *   ids: [discussion.id],
 *   queryKey: [manifest.id, "discussions"],
 *   fetch: async ids => {
 *     const res = await fetcher({
 *       plugin: manifest.id,
 *       method: "get",
 *       module: "content/discussions",
 *       path: "/permissions",
 *       args: { query: { ids: ids.join(",") } },
 *     });
 *     if (res.status !== 200) throw new Error("Loading permissions failed.");
 *
 *     return await res.json();
 *   },
 * });
 *
 * permissions.of(discussion.id).canEdit;
 * ```
 */
export const useContentPermissions = <TId extends number | string>({
  fetch,
  ids,
  queryKey,
}: {
  /**
   * Calls `GET /{publicApi.path}/permissions` with `ids` joined by commas.
   * Gets at most 50 ids per call. Throw on anything but `200`.
   */
  fetch: (ids: TId[]) => Promise<ContentPermissionsResponse<TId>>;
  /** The records on screen, any number and in any order. */
  ids: readonly TId[];
  /** The prefix of the content type's queries, e.g. `[manifest.id, "discussions"]`. */
  queryKey: QueryKey;
}) => {
  const session = useSessionQuery();
  const userId = session.data?.user?.id ?? null;
  const [limit] = React.useState(() => createLimiter(MAX_CONCURRENT_BATCHES));

  const groups = usePermissionBatches(ids, hashKey([...queryKey, userId]));
  const batches = useQueries({
    combine: combineBatches<TId>,
    queries: groups.map(batch => ({
      enabled: !session.isPending,
      queryFn: async () => await limit(async () => await fetch(batch)),
      queryKey: permissionsQueryKey(queryKey, batch, userId),
      retry: false,
      staleTime: OPERATIONAL_STALE_TIME,
      refetchOnMount: true,
    })),
  });

  // Stable until an answer changes, so memoized rows that receive it skip
  // re-rendering.
  const of = React.useCallback(
    (id: TId): ContentPermissions => {
      const item = batches.byId.get(String(id));

      return item
        ? {
            canClose: item.canClose ?? false,
            canComment: item.canComment ?? false,
            canCreate: item.canCreate ?? false,
            canDelete: item.canDelete,
            canEdit: item.canEdit,
            canHide: item.canHide,
            canMove: item.canMove ?? false,
            canReact: item.canReact ?? false,
            canReport: item.canReport,
            canWarn: item.canWarn ?? false,
          }
        : NO_PERMISSIONS;
    },
    [batches.byId],
  );

  return {
    /** `true` when a batch failed; its records read as all `false`. */
    isError: batches.isError,
    /** `true` while the session or any batch waits for its first answer. */
    isPending: session.isPending || batches.isPending,
    /** The permissions of one record, all `false` until known. */
    of,
  };
};

/**
 * Warms what `useContentPermissions` asks, from a route loader, so the page
 * renders on the server with the visitor's own buttons and composer instead of
 * swapping them in after hydration. Pass the same `queryKey` and `fetch` as
 * the hook. Does nothing during a render shared by every visitor (prerender,
 * HTML cache): the browser asks there. Never throws; a failed batch is asked
 * again in the browser.
 *
 * @example
 * ```ts
 * loader: async ({ context: { queryClient } }) => {
 *   await queryContentPermissions(queryClient, {
 *     ids: [discussion.id],
 *     queryKey: [manifest.id, "discussions"],
 *     fetch: fetchDiscussionPermissions,
 *   });
 * };
 * ```
 */
export const queryContentPermissions = async <TId extends number | string>(
  queryClient: QueryClient,
  {
    fetch,
    ids,
    queryKey,
  }: {
    fetch: (ids: TId[]) => Promise<ContentPermissionsResponse<TId>>;
    ids: readonly TId[];
    queryKey: QueryKey;
  },
): Promise<void> => {
  if (isSharedRenderRequest()) return;
  const session = await queryClient
    .query(sessionQueryOptions())
    .catch(() => null);
  if (!session) return;
  const userId = session.user?.id ?? null;
  const limit = createLimiter(MAX_CONCURRENT_BATCHES);

  await Promise.all(
    contentPermissionBatches(ids).map(
      async batch =>
        await queryClient
          .query({
            queryFn: async () => await limit(async () => await fetch(batch)),
            queryKey: permissionsQueryKey(queryKey, batch, userId),
            retry: false,
            staleTime: OPERATIONAL_STALE_TIME,
          })
          .catch(() => undefined),
    ),
  );
};
