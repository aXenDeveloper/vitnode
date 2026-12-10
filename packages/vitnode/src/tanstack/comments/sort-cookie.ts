import { useQueryClient } from "@tanstack/react-query";
import React from "react";

export const CONTENT_COMMENT_SORTS = ["oldest", "newest", "top"] as const;
export type ContentCommentSort = (typeof CONTENT_COMMENT_SORTS)[number];

export const COMMENT_SORT_COOKIE_NAME = "vitnode_comments_sort";
const COMMENT_SORT_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
const DEFAULT_SORT: ContentCommentSort = "oldest";

/** Where `loadCommentSort` leaves the sort the server rendered. */
export const COMMENT_SORT_QUERY_KEY = ["core", "comments", "sort"] as const;

/** The sort saved in a `Cookie` header, or `oldest` when none or unknown. */
export const commentSortFromCookies = (
  cookieHeader: null | string | undefined,
): ContentCommentSort => {
  const value = cookieHeader
    ?.split(";")
    .map(part => part.trim())
    .find(part => part.startsWith(`${COMMENT_SORT_COOKIE_NAME}=`))
    ?.slice(COMMENT_SORT_COOKIE_NAME.length + 1);

  return CONTENT_COMMENT_SORTS.find(sort => sort === value) ?? DEFAULT_SORT;
};

const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

/** Saves the reader's comment sort for a year, for every comment section. */
export const saveCommentSort = (sort: ContentCommentSort) => {
  globalThis.document.cookie = `${COMMENT_SORT_COOKIE_NAME}=${sort}; path=/; max-age=${COMMENT_SORT_COOKIE_MAX_AGE}; samesite=lax`;
  for (const listener of listeners) listener();
};

/**
 * The comment sort the reader saved. The server renders the one
 * `loadCommentSort` read from the request, and hydration starts from it. A
 * page rendered once for every visitor (the shared HTML cache) has none, so it
 * renders `oldest` and switches to the cookie right after hydration.
 */
export const useSavedCommentSort = (): ContentCommentSort => {
  const queryClient = useQueryClient();

  return React.useSyncExternalStore(
    subscribe,
    () => commentSortFromCookies(globalThis.document.cookie),
    () =>
      queryClient.getQueryData<ContentCommentSort>(COMMENT_SORT_QUERY_KEY) ??
      DEFAULT_SORT,
  );
};
