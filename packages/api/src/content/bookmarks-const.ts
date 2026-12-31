/**
 * The limits and error codes of private member bookmarks, without a schema
 * library: what a Save button needs on every page. The response schemas are
 * in `@vitnode/api/content/bookmarks`. Browser-safe.
 */
/** Most bookmarks one member keeps, across every content type. */
export const CONTENT_BOOKMARKS_MAX = 5000;

/** Most records one `GET /bookmarks/state` asks about. */
export const CONTENT_BOOKMARKS_STATE_MAX_IDS = 100;

/** Cards per `GET /bookmarks` page unless `first` says otherwise. */
export const CONTENT_BOOKMARKS_PAGE_DEFAULT = 20;

/** The largest `first` a `GET /bookmarks` page takes. */
export const CONTENT_BOOKMARKS_PAGE_MAX = 50;

/** The `error` of a refused `PUT /bookmarks`. */
export const CONTENT_BOOKMARK_ERROR_CODES = [
  /** The record is missing, unpublished, hidden or unreadable: one answer for all. */
  "unavailable",
  /** The member already keeps {@link CONTENT_BOOKMARKS_MAX} bookmarks. */
  "limit_reached",
] as const;

export type ContentBookmarkErrorCode =
  (typeof CONTENT_BOOKMARK_ERROR_CODES)[number];
