import type {
  PublicSiteNavigation,
  SiteNavigationDropdownLink,
  SiteNavigationItemRef,
  SiteNavigationLink,
} from "@vitnode/api/lib/site-navigation";

import {
  isSiteNavigationIconId,
  resolveSiteNavigationText,
} from "@vitnode/api/lib/site-navigation-display";

import type { NavItemDefinition } from "@/lib/nav-items";
import type { NavigationConfig } from "@/lib/navigation";
import type {
  HeaderNavActionItem,
  HeaderNavChildItem,
  HeaderNavItem,
  HeaderNavTranslate,
  MobileNavBarItem,
} from "@/views/layouts/theme/header/header-nav";

import { isNavActionItem } from "@/lib/nav-items";
import {
  isNavigationItemConfig,
  isValidNavigationHref,
} from "@/lib/navigation";
import { headerNavItemsFrom } from "@/views/layouts/theme/header/header-nav";

/** Both menus as the header, the mobile bar and its menu render them. */
export interface SiteNavigationModel {
  bottomBar: MobileNavBarItem[];
  header: HeaderNavItem[];
  /** `published` when AdminCP menus replace the configured ones. */
  origin: "config" | "published";
}

interface Language {
  defaultLocale: string;
  locale: string;
}

const childOf = (
  link: SiteNavigationDropdownLink,
  language: Language,
): HeaderNavChildItem => {
  const icon = isSiteNavigationIconId(link.icon) ? link.icon : undefined;
  const description = resolveSiteNavigationText(link.description, language);

  return {
    href: link.href,
    id: link.id,
    label: resolveSiteNavigationText(link.label, language) || link.href,
    ...(description ? { description } : {}),
    ...(icon ? { icon } : {}),
    ...(link.isOpenInNewTab ? { isOpenInNewTab: true } : {}),
  };
};

/** How rows that show a plugin's item find it and translate its texts. */
export interface NavItemResolver {
  /** The item a row points at, or `undefined` once its plugin is gone. */
  find: (ref: SiteNavigationItemRef) => NavItemDefinition | undefined;
  /** The message of an item's `title` or `description` key. */
  translate: HeaderNavTranslate;
}

const NO_ITEMS: NavItemResolver = {
  find: () => undefined,
  translate: () => undefined,
};

/**
 * A row as a tab or link: its own link, or the plugin item it shows - the
 * row's label, description and icon when set, the item's otherwise. `null`
 * for an item that no longer exists.
 */
const entryOf = (
  link: SiteNavigationDropdownLink,
  language: Language,
  items: NavItemResolver,
): HeaderNavActionItem | HeaderNavChildItem | null => {
  if (!link.item) return childOf(link, language);
  const item = items.find(link.item);
  if (!item) return null;
  const icon = isSiteNavigationIconId(link.icon) ? link.icon : item.icon;
  const label =
    resolveSiteNavigationText(link.label, language) ||
    (items.translate(item.title) ?? item.title);
  if (isNavActionItem(item)) {
    return {
      action: item.action,
      id: link.id,
      label,
      ...(icon ? { icon } : {}),
    };
  }
  const description =
    resolveSiteNavigationText(link.description, language) ||
    (item.description === undefined
      ? undefined
      : items.translate(item.description));

  return {
    href: item.href,
    id: link.id,
    label,
    ...(description ? { description } : {}),
    ...(icon ? { icon } : {}),
    ...(item.isOpenInNewTab ? { isOpenInNewTab: true } : {}),
  };
};

/** A header row or dropdown link: actions and missing items render nothing. */
export const resolveHeaderNavLink = (
  link: SiteNavigationDropdownLink,
  language: Language,
  items: NavItemResolver,
): HeaderNavChildItem | null => {
  const entry = entryOf(link, language, items);

  if (!entry || "action" in entry) return null;
  const layout = link.presentation;
  if (!layout) return entry;
  if (layout.type === "group") {
    const heading = resolveSiteNavigationText(layout.heading, language);
    return heading
      ? { ...entry, presentation: { type: "group", heading } }
      : entry;
  }
  // Drafts can contain incomplete or unsafe addresses while typing.
  const image =
    layout.image && isValidNavigationHref(layout.image)
      ? layout.image
      : undefined;
  return { ...entry, presentation: { type: "featured", image } };
};

/**
 * Published menus as display models: labels and descriptions in `locale`
 * (falling back to the default language, see `resolveSiteNavigationText`),
 * catalog icons as components, row ids as React keys. A row showing a plugin
 * item takes its link, label and icon from `items`; one whose item is gone is
 * left out, a dropdown with its links. Universal and pure.
 */
export const publishedNavigationModel = (
  navigation: Extract<PublicSiteNavigation, { mode: "override" }>,
  language: Language,
  items: NavItemResolver = NO_ITEMS,
): Omit<SiteNavigationModel, "origin"> => ({
  bottomBar: navigation.mobileBottomBar.flatMap(
    link => entryOf(link, language, items) ?? [],
  ),
  header: navigation.header.flatMap(item => {
    const entry = resolveHeaderNavLink(item, language, items);
    if (!entry) return [];
    const children = (item.items ?? []).flatMap(
      child => resolveHeaderNavLink(child, language, items) ?? [],
    );

    return [children.length > 0 ? { ...entry, items: children } : entry];
  }),
});

// A configured item has no label of its own: its plugin's title shows.
const NO_LANGUAGE: Language = { defaultLocale: "", locale: "" };

const configuredItem = (
  item: SiteNavigationItemRef,
  id: string,
): SiteNavigationLink => ({ href: "", id, item, label: [] });

/**
 * The configured menus as display models: links with labels from their
 * message keys, plugins' items (`{ item }` entries) through `items`, as for a
 * published menu.
 */
export const configNavigationModel = (
  config: NavigationConfig | undefined,
  translate: HeaderNavTranslate,
  items: NavItemResolver = NO_ITEMS,
): Omit<SiteNavigationModel, "origin"> => ({
  bottomBar: (config?.mobileBottomBar ?? []).flatMap(
    (entry, index): MobileNavBarItem[] => {
      const id = String(index);
      if (isNavigationItemConfig(entry)) {
        const item = entryOf(
          configuredItem(entry.item, id),
          NO_LANGUAGE,
          items,
        );

        return item ? [item] : [];
      }

      return headerNavItemsFrom({ items: [entry], translate }).map(link => ({
        ...link,
        id,
      }));
    },
  ),
  header: headerNavItemsFrom({
    items: config?.header,
    resolveItem: (ref, id) =>
      resolveHeaderNavLink(configuredItem(ref, id), NO_LANGUAGE, items),
    translate,
  }),
});

/**
 * The menus a page shows: the published ones when AdminCP saved an override,
 * the configured ones otherwise (inherited, prerendered, or not read).
 * Universal and pure.
 */
export const siteNavigationModel = ({
  config,
  items,
  language,
  navigation,
  translate,
}: {
  config: NavigationConfig | undefined;
  /** Finds the plugin items saved rows point at. */
  items?: NavItemResolver;
  language: Language;
  navigation: null | PublicSiteNavigation | undefined;
  translate: HeaderNavTranslate;
}): SiteNavigationModel =>
  navigation?.mode === "override"
    ? {
        ...publishedNavigationModel(navigation, language, items),
        origin: "published",
      }
    : { ...configNavigationModel(config, translate, items), origin: "config" };
