/**
 * RSS 2.0 and Atom 1.0 feeds of published content: the URL contract, the JSON
 * page the delivery route answers with, and the two XML serializers.
 *
 * Browser-safe and dependency-free, so the serializers never pull an XML
 * library into a bundle; only `withSeo` on the server calls them.
 */
import { CONTENT_FEED_SUMMARY_MAX_LENGTH } from "./const";
import { CONTENT_FEED_MEDIA_TYPES } from "./feed-url";
import { isRichTextDocument } from "./rich-text/document";
import { richTextPreview } from "./rich-text/plain-text";
import { escapeXml } from "./sitemap";

export {
  CONTENT_FEED_FORMATS,
  CONTENT_FEED_MEDIA_TYPES,
  CONTENT_FEED_PATH_PREFIX,
  contentFeedPath,
  parseContentFeedPath,
} from "./feed-url";
export type { ContentFeedAddress, ContentFeedFormat } from "./feed-url";

// ---------------------------------------------------------------------------
// The JSON page the delivery route answers with
// ---------------------------------------------------------------------------

/** A public URL as the API reports it: a path, and an origin for a locale domain. */
export interface ContentFeedUrl {
  origin?: string;
  path: string;
}

/** One record in a feed, as `/delivery/feed` reports it. */
export interface ContentFeedItem {
  /** The record's id, as a string. Stable across edits, slug changes and moves. */
  itemId: string;
  /** The language the item is actually in, after the public fallback. */
  locale: null | string;
  /** ISO 8601. When the record was published. */
  publishedAt: string;
  /** Plain text, at most `CONTENT_FEED_SUMMARY_MAX_LENGTH` characters. */
  summary: null | string;
  title: string;
  /** ISO 8601. The later of the publication and the last edit. */
  updatedAt: string;
  url: ContentFeedUrl;
}

/** The newest public records of one feed, as `/delivery/feed` reports them. */
export interface ContentFeedPage {
  /** The content type the items come from, e.g. `blog.post`. */
  contentTypeId: string;
  items: ContentFeedItem[];
  /** The HTML page the feed mirrors: the list, or the scope's own page. */
  link: ContentFeedUrl | null;
  /** The feed's language, or `null` for a nonlocalized content type. */
  locale: null | string;
  scope: null | { id: string; title: string };
  site: { description: null | string; name: string };
  /** `delivery.feed.title`. */
  title: string;
}

// ---------------------------------------------------------------------------
// Text
// ---------------------------------------------------------------------------

/**
 * Characters XML 1.0 forbids - C0 controls other than tab, line feed and
 * carriage return, U+FFFE/U+FFFF and unpaired surrogates. They are dropped,
 * since an XML parser rejects the whole document over a single one.
 */
const XML_INVALID = /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu;

/** `value` without the characters XML 1.0 cannot carry. */
export const stripXmlInvalidCharacters = (value: string): string =>
  value.replace(XML_INVALID, "");

/** Escapes text for an XML element or attribute, after dropping invalid characters. */
const xmlText = (value: string): string =>
  escapeXml(stripXmlInvalidCharacters(value));

const collapse = (value: string): string => value.replace(/\s+/g, " ").trim();

/**
 * A plain-text summary of at most `max` characters from a text or rich-text
 * value: whitespace collapsed, XML-invalid characters dropped, and cut at a
 * word boundary with an ellipsis when it is longer. Rich text is read only as
 * far as the limit needs - never as HTML. `null` when there is no text.
 */
export const contentFeedSummary = (
  value: unknown,
  max: number = CONTENT_FEED_SUMMARY_MAX_LENGTH,
): null | string => {
  const raw = isRichTextDocument(value)
    ? richTextPreview(value, max + 1)
    : typeof value === "string"
      ? value.slice(0, max * 4)
      : "";
  const text = collapse(stripXmlInvalidCharacters(raw));
  if (text === "") return null;

  const chars = [...text];
  if (chars.length <= max) return text;

  const cut = chars.slice(0, max - 1).join("");
  const space = cut.lastIndexOf(" ");
  const head = space > max / 2 ? cut.slice(0, space) : cut;

  return `${head.replace(/[\s.,;:!?-]+$/u, "")}…`;
};

/** A single-line title with invalid characters dropped, or `null` when empty. */
export const contentFeedTitle = (value: unknown): null | string => {
  if (typeof value !== "string") return null;
  const text = collapse(stripXmlInvalidCharacters(value));

  return text === "" ? null : text;
};

// ---------------------------------------------------------------------------
// Stable identifiers
// ---------------------------------------------------------------------------

const UUID_URL_NAMESPACE = "6ba7b811-9dad-11d1-80b4-00c04fd430c8";

const uuidBytes = (uuid: string): Uint8Array => {
  const hex = uuid.replaceAll("-", "");
  const bytes = new Uint8Array(16);
  for (let index = 0; index < 16; index += 1) {
    bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }

  return bytes;
};

const uuidString = (bytes: Uint8Array): string => {
  const hex = [...bytes].map(byte => byte.toString(16).padStart(2, "0"));

  return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex.slice(6, 8).join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10, 16).join("")}`;
};

/** An RFC 9562 version 5 (SHA-1, name-based) UUID. */
const uuidV5 = async (namespace: string, name: string): Promise<string> => {
  const nameBytes = new TextEncoder().encode(name);
  const input = new Uint8Array(16 + nameBytes.length);
  input.set(uuidBytes(namespace));
  input.set(nameBytes, 16);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-1", input));
  const bytes = digest.slice(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  return uuidString(bytes);
};

/**
 * The permanent id of one feed item: a `urn:uuid:` derived from the site's
 * feed namespace, the content type and the record id - and the feed language,
 * since each language's item is its own representation. Nothing that can be
 * edited (title, slug, category, forum) is part of it, so it survives edits,
 * slug changes and moves.
 */
export const contentFeedEntryId = async ({
  contentTypeId,
  itemId,
  locale,
  namespace,
}: {
  contentTypeId: string;
  itemId: number | string;
  locale: null | string;
  /** The site's immutable feed namespace, e.g. its first public host. */
  namespace: string;
}): Promise<string> =>
  `urn:uuid:${await uuidV5(
    await uuidV5(UUID_URL_NAMESPACE, `vitnode-feed:${namespace}`),
    `entry:${contentTypeId}:${String(itemId)}:${locale ?? ""}`,
  )}`;

/** The permanent id of one feed: its key, scope and language under the namespace. */
export const contentFeedId = async ({
  key,
  locale,
  namespace,
  scope,
}: {
  key: string;
  locale: null | string;
  namespace: string;
  scope: null | string;
}): Promise<string> =>
  `urn:uuid:${await uuidV5(
    await uuidV5(UUID_URL_NAMESPACE, `vitnode-feed:${namespace}`),
    `feed:${key}:${scope ?? ""}:${locale ?? ""}`,
  )}`;

// ---------------------------------------------------------------------------
// XML
// ---------------------------------------------------------------------------

/** One item, resolved to absolute URLs and dates, ready to serialize. */
export interface ContentFeedDocumentEntry {
  id: string;
  published: Date;
  summary: null | string;
  title: string;
  updated: Date;
  url: string;
}

/** One feed, resolved to absolute URLs and dates, ready to serialize. */
export interface ContentFeedDocument {
  /** The HTML page the feed mirrors. */
  alternateUrl: string;
  /** The feed-level author: the site, since items name no person. */
  author: string;
  description: string;
  entries: readonly ContentFeedDocumentEntry[];
  id: string;
  /** A BCP 47 tag, or `null`. */
  language: null | string;
  /** This feed's own absolute URL. */
  selfUrl: string;
  title: string;
}

/**
 * The timestamp an empty feed reports as `updated`: fixed rather than "now",
 * so an unchanged empty feed is byte-for-byte the same document every time.
 */
export const CONTENT_FEED_EMPTY_UPDATED = new Date(0);

const validDate = (value: Date): Date =>
  Number.isNaN(value.getTime()) ? CONTENT_FEED_EMPTY_UPDATED : value;

/** RFC 3339 in UTC, to the second: `2026-03-01T08:00:00Z`. */
export const contentFeedRfc3339 = (value: Date): string =>
  `${validDate(value).toISOString().slice(0, 19)}Z`;

/** RFC 822 (as RSS 2.0 requires) in GMT: `Sun, 01 Mar 2026 08:00:00 GMT`. */
export const contentFeedRfc822 = (value: Date): string =>
  validDate(value).toUTCString();

/** The newest `updated` of the entries, or the fixed empty-feed timestamp. */
export const contentFeedUpdated = (
  entries: readonly ContentFeedDocumentEntry[],
): Date =>
  entries.reduce<Date>(
    (latest, entry) =>
      validDate(entry.updated) > latest ? validDate(entry.updated) : latest,
    CONTENT_FEED_EMPTY_UPDATED,
  );

const DECLARATION = '<?xml version="1.0" encoding="UTF-8"?>';

const GENERATOR = "VitNode";

/**
 * An RSS 2.0 document: `channel` with title, link, description, language,
 * `lastBuildDate` (the newest item's update, so the bytes only change with
 * the content), an `atom:link rel="self"`, and one `item` per entry with a
 * title, link, description, `guid isPermaLink="false"` and `pubDate`. Every
 * text and attribute is escaped exactly once, here.
 */
export const contentFeedRssXml = (feed: ContentFeedDocument): string => {
  const lines = [
    DECLARATION,
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    `    <title>${xmlText(feed.title)}</title>`,
    `    <link>${xmlText(feed.alternateUrl)}</link>`,
    `    <description>${xmlText(feed.description)}</description>`,
    ...(feed.language
      ? [`    <language>${xmlText(feed.language)}</language>`]
      : []),
    ...(feed.entries.length > 0
      ? [
          `    <lastBuildDate>${contentFeedRfc822(contentFeedUpdated(feed.entries))}</lastBuildDate>`,
        ]
      : []),
    `    <generator>${GENERATOR}</generator>`,
    `    <atom:link href="${xmlText(feed.selfUrl)}" rel="self" type="${CONTENT_FEED_MEDIA_TYPES.rss}"/>`,
  ];

  for (const entry of feed.entries) {
    lines.push(
      "    <item>",
      `      <title>${xmlText(entry.title)}</title>`,
      `      <link>${xmlText(entry.url)}</link>`,
      ...(entry.summary === null
        ? []
        : [`      <description>${xmlText(entry.summary)}</description>`]),
      `      <guid isPermaLink="false">${xmlText(entry.id)}</guid>`,
      `      <pubDate>${contentFeedRfc822(entry.published)}</pubDate>`,
      "    </item>",
    );
  }

  lines.push("  </channel>", "</rss>");

  return `${lines.join("\n")}\n`;
};

/**
 * An Atom 1.0 (RFC 4287) document: `feed` with id, title, subtitle, updated,
 * the site as author, `self` and `alternate` links, and one `entry` per item
 * with id, title, alternate link, published, updated and a text summary. An
 * empty feed reports {@link CONTENT_FEED_EMPTY_UPDATED} as `updated`.
 */
export const contentFeedAtomXml = (feed: ContentFeedDocument): string => {
  const lines = [
    DECLARATION,
    `<feed xmlns="http://www.w3.org/2005/Atom"${feed.language ? ` xml:lang="${xmlText(feed.language)}"` : ""}>`,
    `  <id>${xmlText(feed.id)}</id>`,
    `  <title type="text">${xmlText(feed.title)}</title>`,
    `  <subtitle type="text">${xmlText(feed.description)}</subtitle>`,
    `  <updated>${contentFeedRfc3339(contentFeedUpdated(feed.entries))}</updated>`,
    `  <author><name>${xmlText(feed.author)}</name></author>`,
    `  <link href="${xmlText(feed.selfUrl)}" rel="self" type="${CONTENT_FEED_MEDIA_TYPES.atom}"/>`,
    `  <link href="${xmlText(feed.alternateUrl)}" rel="alternate" type="text/html"/>`,
    `  <generator>${GENERATOR}</generator>`,
  ];

  for (const entry of feed.entries) {
    lines.push(
      "  <entry>",
      `    <id>${xmlText(entry.id)}</id>`,
      `    <title type="text">${xmlText(entry.title)}</title>`,
      `    <link href="${xmlText(entry.url)}" rel="alternate" type="text/html"/>`,
      `    <published>${contentFeedRfc3339(entry.published)}</published>`,
      `    <updated>${contentFeedRfc3339(entry.updated)}</updated>`,
      ...(entry.summary === null
        ? []
        : [`    <summary type="text">${xmlText(entry.summary)}</summary>`]),
      "  </entry>",
    );
  }

  lines.push("</feed>");

  return `${lines.join("\n")}\n`;
};
