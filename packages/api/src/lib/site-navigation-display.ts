import type {
  PublicSiteNavigation,
  SiteNavigationItemRef,
} from "./site-navigation";

/**
 * The catalog of icons a saved menu may reference, by id. The web app maps
 * each id to a Phosphor component; an id it does not know renders no icon.
 * Append only: removing an id turns existing icons off.
 */
export const SITE_NAVIGATION_ICON_IDS = [
  "home",
  "book-open",
  "newspaper",
  "messages-square",
  "message-circle",
  "compass",
  "list",
  "layout-grid",
  "search",
  "puzzle",
  "lightbulb",
  "users",
  "user",
  "calendar",
  "image",
  "video",
  "music",
  "shopping-bag",
  "store",
  "credit-card",
  "gift",
  "heart",
  "star",
  "trophy",
  "flame",
  "sparkles",
  "rocket",
  "zap",
  "bell",
  "megaphone",
  "mail",
  "info",
  "circle-help",
  "life-buoy",
  "file-text",
  "folder",
  "bookmark",
  "tag",
  "map-pin",
  "globe",
  "link",
  "rss",
  "code",
  "gamepad",
  "graduation-cap",
  "briefcase",
  "palette",
  "camera",
  "shield",
  "settings",
] as const;

export type SiteNavigationIconId = (typeof SITE_NAVIGATION_ICON_IDS)[number];

const ICON_IDS: ReadonlySet<string> = new Set(SITE_NAVIGATION_ICON_IDS);

/** Whether `id` names an icon of the catalog. */
export const isSiteNavigationIconId = (
  id: unknown,
): id is SiteNavigationIconId => typeof id === "string" && ICON_IDS.has(id);

/** `pluginId:itemId`, e.g. `@vitnode/core:notifications`. */
export const siteNavigationItemKey = (item: SiteNavigationItemRef): string =>
  `${item.pluginId}:${item.itemId}`;

/** The public state when nothing was ever saved. */
export const INHERITED_PUBLIC_SITE_NAVIGATION: PublicSiteNavigation = {
  mode: "inherit",
  revision: 0,
};

/**
 * The text of a label or description in `locale`. One rule for the site and
 * the AdminCP preview: the locale's own value, else the default language's,
 * else the first language saved, else `""`. Blank values count as missing.
 */
export const resolveSiteNavigationText = (
  value: readonly { languageCode: string; value: string }[] | undefined,
  { defaultLocale, locale }: { defaultLocale: string; locale: string },
): string => {
  let first: string | undefined;
  let fallback: string | undefined;
  for (const item of value ?? []) {
    if (!item.value.trim()) continue;
    if (item.languageCode === locale) return item.value;
    if (item.languageCode === defaultLocale) fallback ??= item.value;
    first ??= item.value;
  }
  return fallback ?? first ?? "";
};
