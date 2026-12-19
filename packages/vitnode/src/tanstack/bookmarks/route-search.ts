/** The translation namespaces the Bookmarks page renders with. */
export const BOOKMARKS_NAMESPACES = ["core.global", "core.bookmarks"] as const;

/** `/bookmarks?type=forum.topic`: one content type, or every one without it. */
export interface BookmarksRouteSearch {
  type?: string;
}

// The shape `defineContentType` accepts for an id.
const CONTENT_TYPE_ID = /^[a-z0-9]+(?:\.[a-z0-9-]+)+$/;

/** Keeps a well-formed content type id in `type` and drops everything else. */
export const normalizeBookmarksSearch = (
  search: Record<string, unknown>,
): BookmarksRouteSearch =>
  typeof search.type === "string" &&
  search.type.length <= 100 &&
  CONTENT_TYPE_ID.test(search.type)
    ? { type: search.type }
    : {};
