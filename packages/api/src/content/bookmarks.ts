import { z } from "zod";

import { CONTENT_ID_KEY_LENGTH } from "./const";

/**
 * The contract of private member bookmarks, shared by the API and the
 * browser: limits, error codes and the response shapes of
 * `/api/@vitnode/core/content/bookmarks`. Browser-safe.
 */

export {
  CONTENT_BOOKMARK_ERROR_CODES,
  CONTENT_BOOKMARKS_MAX,
  CONTENT_BOOKMARKS_PAGE_DEFAULT,
  CONTENT_BOOKMARKS_PAGE_MAX,
  CONTENT_BOOKMARKS_STATE_MAX_IDS,
} from "./bookmarks-const";
export type { ContentBookmarkErrorCode } from "./bookmarks-const";

export const zodContentBookmarkTypeId = z.string().trim().min(1).max(100);

export const zodContentBookmarkItemId = z.union([
  z.string().trim().min(1).max(CONTENT_ID_KEY_LENGTH),
  z.number().int().positive(),
]);

/** One saved record as the Bookmarks list shows it, resolved for the viewer. */
export const zodContentBookmarkCard = z.object({
  /**
   * The id of a public author, for collapsing a member the viewer ignores;
   * `null` without one.
   */
  authorId: z.number().int().nullable(),
  contentTypeId: z.string(),
  /** Plain text from the record's public body, cut short; `null` without one. */
  excerpt: z.string().nullable(),
  /** The thumbnail, or `null`. */
  image: z
    .object({
      height: z.number().int().positive().nullable(),
      url: z.string(),
      width: z.number().int().positive().nullable(),
    })
    .nullable(),
  /** Canonical id key: a serial, bigint or UUID as text. */
  itemId: z.string(),
  /** The i18n key of the content type's noun, an ICU plural (`count`). */
  label: z.string(),
  /** The language the title is in; `null` for an unlocalized type. */
  locale: z.string().nullable(),
  pluginId: z.string(),
  savedAt: z.coerce.date(),
  title: z.string(),
  /** The record's current public URL, in the viewer's language. */
  url: z.string(),
});

export type ContentBookmarkCard = z.infer<typeof zodContentBookmarkCard>;

/** A content type members can bookmark, for the list's filters. */
export const zodContentBookmarkType = z.object({
  contentTypeId: z.string(),
  label: z.string(),
  pluginId: z.string(),
});

export type ContentBookmarkType = z.infer<typeof zodContentBookmarkType>;

/** One `GET /bookmarks` page. There is no total: denied records are skipped. */
export const zodContentBookmarksPage = z.object({
  edges: z.array(zodContentBookmarkCard),
  pageInfo: z.object({
    endCursor: z.string().nullable(),
    hasNextPage: z.boolean(),
  }),
  types: z.array(zodContentBookmarkType),
});

export type ContentBookmarksPage = z.infer<typeof zodContentBookmarksPage>;

/** What `PUT /bookmarks` answers. */
export const zodContentBookmarkSaved = z.object({
  saved: z.literal(true),
  savedAt: z.coerce.date(),
});

/** What `GET /bookmarks/state` answers: only the saved ids among those asked. */
export const zodContentBookmarkState = z.object({
  items: z.array(z.object({ id: z.string(), savedAt: z.coerce.date() })),
});

export type ContentBookmarkState = z.infer<typeof zodContentBookmarkState>;
