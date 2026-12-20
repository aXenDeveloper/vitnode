/**
 * Why a Recycle Bin restore or purge of one record was refused - returned per
 * row by the bin's bulk routes, and as the `code` of a `409` from the single
 * ones. Browser-safe, so the AdminCP translates each one.
 */
export const CONTENT_TRASH_CODES = {
  /** A container or category the record was filed in no longer exists. */
  containerMissing: "CONTENT_TRASH_CONTAINER_MISSING",
  /** The descendant count changed since the impact the purge confirmed. */
  impactChanged: "CONTENT_TRASH_IMPACT_CHANGED",
  /** The record is not in the Recycle Bin (any more). */
  notTrashed: "CONTENT_NOT_TRASHED",
  /** The thread root or parent is still in the Recycle Bin: restore it first. */
  parentTrashed: "CONTENT_TRASH_PARENT_TRASHED",
  /** A purge holds the entry; it is neither restorable nor purgeable twice. */
  purging: "CONTENT_TRASH_PURGING",
  /** Other content still references the record through a restricting relation. */
  referenced: "CONTENT_TRASH_REFERENCED",
  /** The entry was restored and trashed again since the job was queued. */
  stale: "CONTENT_TRASH_STALE",
  /** The retention worker only purges what has expired. */
  notExpired: "CONTENT_TRASH_NOT_EXPIRED",
  /** The plugin that registered the content type is not installed. */
  typeNotInstalled: "CONTENT_TRASH_TYPE_NOT_INSTALLED",
  /** The viewer may not act on this content type, container or record. */
  forbidden: "CONTENT_TRASH_FORBIDDEN",
  /** No such entry - or none this viewer may know of. */
  notFound: "CONTENT_TRASH_NOT_FOUND",
} as const;
