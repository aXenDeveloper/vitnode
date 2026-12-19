import type { LocaleRouting } from "@vitnode/api/lib/i18n/locale-routing";

import { CONTENT_FEED_MEDIA_TYPES } from "@vitnode/api/content/feed-url";
import { CONFIG } from "@vitnode/api/lib/config";

import { getIntlRuntime } from "../i18n/runtime";

export const X_DEFAULT_HREFLANG = "x-default";

/** A `<link>` a route's `head` emits. */
export interface RouteHeadLink {
  href: string;
  hrefLang?: string;
  rel: "alternate" | "canonical";
  /** A feed link's human-readable name. */
  title?: string;
  /** A feed link's media type, e.g. `application/rss+xml`. */
  type?: string;
}

/** One feed a page announces with `<link rel="alternate">` for readers to discover. */
export interface RouteHeadFeed {
  format: "atom" | "rss";
  /** The feed's internal path, e.g. `/feeds/blog.rss`. Localized like the page. */
  path: string;
  /** What a reader shows when it offers the feed, e.g. "VitNode Blog (RSS)". */
  title: string;
}

/** A page's internal (unprefixed) path per locale code, e.g. `{ en: "/blog/hello" }`. */
export type LocaleAlternates = Readonly<Record<string, string>>;

interface LocaleAlternateLinksBase {
  /** The locale being rendered; picks the canonical link. */
  locale: string;
  /** Defaults to the app's configured locale routing. */
  localeRouting?: LocaleRouting;
  /** Defaults to the configured web origin; a locale bound to its own domain uses that domain. */
  webOrigin?: string | URL;
}

/**
 * Either explicit per-locale paths (`alternates`), or one `internalPathname`
 * that exists in every locale (`locales`, defaulting to all configured ones).
 */
export type LocaleAlternateLinksOptions = LocaleAlternateLinksBase &
  (
    | { alternates: LocaleAlternates }
    | { internalPathname: string; locales?: readonly string[] }
  );

export const isInternalPathname = (value: unknown): value is string =>
  typeof value === "string" && /^\/(?![/\\])/.test(value);

const alternatesOf = (
  options: LocaleAlternateLinksOptions,
  localeRouting: LocaleRouting,
): [string, string][] => {
  const entries =
    "alternates" in options
      ? Object.entries(options.alternates)
      : (options.locales ?? localeRouting.locales).map(
          (locale): [string, string] => [locale, options.internalPathname],
        );

  return entries.filter(
    ([locale, pathname]) =>
      localeRouting.isSupportedLocale(locale) && isInternalPathname(pathname),
  );
};

const absoluteHref = (
  origin: () => string | URL,
  pathname: string,
): string | undefined => {
  try {
    const url = new URL(origin());
    url.pathname = pathname;
    url.search = "";
    url.hash = "";

    return url.href;
  } catch {
    return undefined;
  }
};

/**
 * The canonical link and `hreflang` alternates of a page that exists in several
 * locales, as absolute URLs with each locale's prefix or domain applied: a
 * `canonical` for `locale` (the default locale's URL when `locale` has none),
 * one `alternate` per locale, and `x-default` pointing at the default locale
 * when it is one of them.
 *
 * Unsupported locales and paths that are not internal (`/...`) are skipped;
 * returns `[]` when nothing is left. Universal.
 */
export const localeAlternateLinks = (
  options: LocaleAlternateLinksOptions,
): RouteHeadLink[] => {
  const localeRouting = options.localeRouting ?? getIntlRuntime().localeRouting;
  const webOrigin = () => options.webOrigin ?? CONFIG.web;

  const hrefs = new Map<string, string>();
  for (const [locale, internalPathname] of alternatesOf(
    options,
    localeRouting,
  )) {
    const target = localeRouting.canonicalUrlFor(internalPathname, locale);
    const { origin } = target;
    const href = absoluteHref(
      origin === undefined ? webOrigin : () => origin,
      target.pathname,
    );
    if (href !== undefined) hrefs.set(locale, href);
  }

  if (hrefs.size === 0) return [];

  const fallback = hrefs.get(localeRouting.defaultLocale);
  const canonical = hrefs.get(options.locale) ?? fallback;

  return [
    ...(canonical === undefined
      ? []
      : [{ href: canonical, rel: "canonical" as const }]),
    ...[...hrefs].map(([hrefLang, href]) => ({
      href,
      hrefLang,
      rel: "alternate" as const,
    })),
    ...(fallback === undefined
      ? []
      : [
          {
            href: fallback,
            hrefLang: X_DEFAULT_HREFLANG,
            rel: "alternate" as const,
          },
        ]),
  ];
};

export const declaredLocaleAlternates = (
  matches: readonly { links?: unknown }[],
): ReadonlyMap<string, string> | undefined => {
  for (let index = matches.length - 1; index >= 0; index--) {
    const { links } = matches[index];
    if (!Array.isArray(links)) continue;

    const alternates = new Map<string, string>();
    for (const link of links as unknown[]) {
      if (typeof link !== "object" || link === null) continue;

      const { href, hrefLang, rel } = link as Partial<RouteHeadLink>;
      if (
        rel === "alternate" &&
        typeof hrefLang === "string" &&
        hrefLang !== X_DEFAULT_HREFLANG &&
        typeof href === "string"
      ) {
        alternates.set(hrefLang, href);
      }
    }

    if (alternates.size > 0) return alternates;
  }

  return undefined;
};

/**
 * `<link rel="alternate" type="application/rss+xml">` (or Atom) for each feed
 * a page announces, as absolute URLs in `locale`'s prefix or domain - the way
 * browsers and feed readers discover a page's feeds. Feeds whose path is not
 * internal are skipped. Universal.
 */
export const feedAlternateLinks = ({
  feeds,
  locale,
  localeRouting: routing,
  webOrigin,
}: {
  feeds: readonly RouteHeadFeed[];
  locale: string;
  localeRouting?: LocaleRouting;
  webOrigin?: string | URL;
}): RouteHeadLink[] => {
  const localeRouting = routing ?? getIntlRuntime().localeRouting;
  const fallbackOrigin = () => webOrigin ?? CONFIG.web;
  const target = localeRouting.isSupportedLocale(locale)
    ? locale
    : localeRouting.defaultLocale;

  return feeds.flatMap(feed => {
    if (!isInternalPathname(feed.path) || feed.title.trim() === "") return [];
    const url = localeRouting.canonicalUrlFor(feed.path, target);
    const { origin } = url;
    const href = absoluteHref(
      origin === undefined ? fallbackOrigin : () => origin,
      url.pathname,
    );

    return href === undefined
      ? []
      : [
          {
            href,
            rel: "alternate" as const,
            title: feed.title,
            type: CONTENT_FEED_MEDIA_TYPES[feed.format],
          },
        ];
  });
};
