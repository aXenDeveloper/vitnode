import type { QueryClient } from "@tanstack/react-query";

import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";

import { COMMENT_SORT_QUERY_KEY, commentSortFromCookies } from "./sort-cookie";

const readCommentSort = createIsomorphicFn()
  .server(() => {
    try {
      return commentSortFromCookies(getRequestHeader("cookie"));
    } catch {
      return commentSortFromCookies(null);
    }
  })
  .client(() => commentSortFromCookies(globalThis.document?.cookie));

/**
 * Puts the reader's saved comment sort in the query cache, so the server
 * renders comment sections in it and hydration starts from the same sort.
 * Skip it for a render shared by every visitor; the browser applies the
 * cookie after hydration there.
 */
export const loadCommentSort = (queryClient: QueryClient) => {
  queryClient.setQueryData(COMMENT_SORT_QUERY_KEY, readCommentSort());
};
