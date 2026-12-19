/**
 * The public URL contract of RSS and Atom feeds: their formats, media types
 * and `/feeds/...` paths. Tiny and browser-safe, so a Subscribe menu can build
 * a feed URL without loading the XML serializers in `./feed`.
 */

/** The two formats every feed is published in. */
export const CONTENT_FEED_FORMATS = ["rss", "atom"] as const;

export type ContentFeedFormat = (typeof CONTENT_FEED_FORMATS)[number];

/** The media type each format is served as, and announced with in `<head>`. */
export const CONTENT_FEED_MEDIA_TYPES = {
  atom: "application/atom+xml",
  rss: "application/rss+xml",
} as const satisfies Record<ContentFeedFormat, string>;

/** Where feeds are served on the web app, before any locale prefix. */
export const CONTENT_FEED_PATH_PREFIX = "/feeds";

const KEY = "[a-z0-9]+(?:-[a-z0-9]+)*";
const SCOPE = "[A-Za-z0-9](?:[A-Za-z0-9-]{0,62}[A-Za-z0-9])?";
const FEED_PATH = new RegExp(
  `^${CONTENT_FEED_PATH_PREFIX}/(${KEY})(?:/(${SCOPE}))?\\.(rss|atom)$`,
);

/** One feed's identity: its key, its format and the scope it is narrowed to. */
export interface ContentFeedAddress {
  format: ContentFeedFormat;
  /** `delivery.feed.key`, e.g. `blog`. */
  key: string;
  /** A category or forum id, or `null` for the whole feed. */
  scope: null | string;
}

/**
 * `/feeds/{key}.{format}`, or `/feeds/{key}/{scope}.{format}` for a scoped
 * feed. Internal: the site's locale prefix or domain is applied on top, like
 * any other page path.
 *
 * @example
 * ```ts
 * contentFeedPath({ format: "atom", key: "forum", scope: "12" });
 * // "/feeds/forum/12.atom"
 * ```
 */
export const contentFeedPath = ({
  format,
  key,
  scope = null,
}: {
  format: ContentFeedFormat;
  key: string;
  scope?: null | number | string;
}): string =>
  `${CONTENT_FEED_PATH_PREFIX}/${key}${scope === null ? "" : `/${encodeURIComponent(String(scope))}`}.${format}`;

/**
 * The inverse of {@link contentFeedPath}, or `null` for anything that is not
 * exactly one feed URL. Strict on purpose: a numeric scope with a leading
 * zero (`/feeds/blog/012.rss`) is a second spelling of another feed and is
 * refused rather than served twice.
 */
export const parseContentFeedPath = (
  pathname: string,
): ContentFeedAddress | null => {
  const match = FEED_PATH.exec(pathname);
  if (!match || match[1].length > 40) return null;

  const scope = match[2] ?? null;
  if (scope !== null && /^\d+$/.test(scope) && !/^[1-9]\d{0,15}$/.test(scope)) {
    return null;
  }

  return { format: match[3] as ContentFeedFormat, key: match[1], scope };
};
