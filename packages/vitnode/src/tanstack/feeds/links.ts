import type { ContentFeedFormat } from "@vitnode/api/content/feed-url";

import {
  CONTENT_FEED_FORMATS,
  contentFeedPath,
} from "@vitnode/api/content/feed-url";

import type { PluginRouteFeed } from "@/routing";

/** Which feed a page offers: a `delivery.feed.key` and, for a scoped feed, the scope id. */
export interface ContentFeedTarget {
  /** `delivery.feed.key`, e.g. `blog`. */
  feedKey: string;
  /** A category or forum id; leave it out for the whole feed. */
  scope?: null | number | string;
}

/**
 * The internal path of one feed, e.g. `/feeds/blog/3.atom`. Localize it like
 * any page path. Universal.
 */
export const contentFeedHref = ({
  feedKey,
  format,
  scope = null,
}: ContentFeedTarget & { format: ContentFeedFormat }): string =>
  contentFeedPath({ format, key: feedKey, scope });

/**
 * The RSS and Atom `<link rel="alternate">` entries of one feed for a plugin
 * route's `head.feeds`. Pass `available: false` - a scope a guest cannot read
 * - and it returns `[]`, so a private category never advertises a feed that
 * answers 404. Universal.
 *
 * @example
 * ```ts
 * head: ({ loaderData }) => ({
 *   title: loaderData.category.name,
 *   feeds: contentFeedLinks({
 *     available: loaderData.category.guestCanRead,
 *     feedKey: "blog",
 *     name: `Blog: ${loaderData.category.name}`,
 *     scope: loaderData.category.id,
 *   }),
 * }),
 * ```
 */
export const contentFeedLinks = ({
  available = true,
  feedKey,
  name,
  scope = null,
}: ContentFeedTarget & {
  /** Whether a guest can read the feed's scope. Defaults to `true`. */
  available?: boolean;
  /** What a reader lists the feed as; the format is appended. */
  name: string;
}): PluginRouteFeed[] =>
  available
    ? CONTENT_FEED_FORMATS.map(format => ({
        format,
        path: contentFeedHref({ feedKey, format, scope }),
        title: `${name} (${format === "rss" ? "RSS" : "Atom"})`,
      }))
    : [];
