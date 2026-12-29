import type { ContentId } from "./ids";
import type { ContentSitemapChangeFrequency } from "./types";

import {
  CONTENT_SITEMAP_DEFAULT_PAGE_SIZE,
  CONTENT_SITEMAP_MAX_URLS,
} from "./const";

/** One line of a sitemap, as the delivery service produces it. */
export interface ContentSitemapEntry {
  /** One of the seven `changefreq` values, or `null` to omit the element. */
  changeFrequency: ContentSitemapChangeFrequency | null;
  itemId: ContentId;

  lastModified: Date;
  /** The language this URL is in, or `null` for a nonlocalized content type. */
  locale: null | string;
  origin?: string;
  path: string;
  priority: null | number;
}

/**
 * One `<url>` element for {@link contentSitemapXml}. A {@link ContentSitemapEntry}
 * is one; a URL that is not a content record - an app's own page - leaves out
 * what it has no reliable value for, `lastModified` included.
 */
export interface ContentSitemapXmlEntry {
  changeFrequency?: ContentSitemapChangeFrequency | null;
  /** Keys `alternates`; any value unique within one document. */
  itemId: ContentId;
  /** Omit it, or pass `null`, when there is no reliable modification date. */
  lastModified?: Date | null;
  locale?: null | string;
  origin?: string;
  path: string;
  priority?: null | number;
}

export const escapeXml = (value: string): string =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

const absolute = (origin: string, path: string): null | string => {
  try {
    return new URL(path, origin).toString();
  } catch {
    return null;
  }
};

const isValidDate = (value: Date | null | undefined): value is Date =>
  value instanceof Date && !Number.isNaN(value.getTime());

/** `priority` at the one precision the protocol illustrates, without a float tail. */
const formatPriority = (priority: number): string => priority.toFixed(1);

/**
 * A `<urlset>` sitemap document from sitemap entries. Paths resolve against
 * the entry's own `origin` or `origin`; an entry whose URL cannot be built is
 * skipped. `lastmod`, `changefreq` and `priority` are left out when absent or
 * `null`.
 */
export const contentSitemapXml = ({
  alternates,
  entries,
  origin,
}: {
  /**
   * The alternates of each entry, keyed by `itemId`. Omit it and no `xhtml:link`
   * element is emitted at all, which is a valid sitemap and the right default.
   */
  alternates?: ReadonlyMap<
    ContentId,
    readonly { locale: string; origin?: string; path: string }[]
  >;
  entries: readonly ContentSitemapXmlEntry[];
  origin: string;
}): string => {
  const withAlternates = alternates !== undefined && alternates.size > 0;
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    withAlternates
      ? '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">'
      : '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ];

  for (const entry of entries) {
    const loc = absolute(entry.origin ?? origin, entry.path);
    if (loc === null) continue;

    lines.push("  <url>");
    lines.push(`    <loc>${escapeXml(loc)}</loc>`);
    if (isValidDate(entry.lastModified)) {
      lines.push(
        `    <lastmod>${escapeXml(entry.lastModified.toISOString())}</lastmod>`,
      );
    }
    if (entry.changeFrequency !== null && entry.changeFrequency !== undefined) {
      lines.push(`    <changefreq>${entry.changeFrequency}</changefreq>`);
    }
    if (entry.priority !== null && entry.priority !== undefined) {
      lines.push(`    <priority>${formatPriority(entry.priority)}</priority>`);
    }

    for (const alternate of alternates?.get(entry.itemId) ?? []) {
      const href = absolute(alternate.origin ?? origin, alternate.path);
      if (href === null) continue;

      lines.push(
        `    <xhtml:link rel="alternate" hreflang="${escapeXml(alternate.locale)}" href="${escapeXml(href)}" />`,
      );
    }

    lines.push("  </url>");
  }

  lines.push("</urlset>");

  return `${lines.join("\n")}\n`;
};

/** One file in a sitemap index. */
export interface ContentSitemapIndexEntry {
  lastModified?: Date;
  /** Relative or absolute; a relative one is resolved against the origin. */
  path: string;
}

/**
 * A `<sitemapindex>` document: what a site serves at `/sitemap.xml` once one
 * file is not enough. A separate document type from {@link contentSitemapXml},
 * with its own root element and `<sitemap>` entries.
 */
export const contentSitemapIndexXml = ({
  entries,
  origin,
}: {
  entries: readonly ContentSitemapIndexEntry[];
  origin: string;
}): string => {
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ];

  for (const entry of entries) {
    const loc = absolute(origin, entry.path);
    if (loc === null) continue;

    lines.push("  <sitemap>");
    lines.push(`    <loc>${escapeXml(loc)}</loc>`);
    if (isValidDate(entry.lastModified)) {
      lines.push(
        `    <lastmod>${escapeXml(entry.lastModified.toISOString())}</lastmod>`,
      );
    }
    lines.push("  </sitemap>");
  }

  lines.push("</sitemapindex>");

  return `${lines.join("\n")}\n`;
};

/**
 * How many files a given number of URLs needs, and how big each one is.
 *
 * At least `1`, so a content type with nothing published serves an empty but
 * valid file rather than a 404. `size` is clamped to the protocol's 50,000-URL
 * ceiling.
 */
export const contentSitemapChunks = ({
  size = CONTENT_SITEMAP_DEFAULT_PAGE_SIZE,
  total,
}: {
  size?: number;
  total: number;
}): { pages: number; size: number } => {
  const clamped = Math.max(
    1,
    Math.min(Math.floor(size), CONTENT_SITEMAP_MAX_URLS),
  );

  return {
    pages: Math.max(1, Math.ceil(Math.max(0, total) / clamped)),
    size: clamped,
  };
};
