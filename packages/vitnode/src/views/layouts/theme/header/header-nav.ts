import type { SiteNavigationIconId } from "@vitnode/api/lib/site-navigation-display";

import type { NavItemAction } from "@/lib/nav-items";
import type {
  NavigationHeaderItemConfig,
  NavigationIcon,
  NavigationItemConfig,
  NavigationDropdownLinkConfig,
} from "@/lib/navigation";

import { isNavigationItemConfig } from "@/lib/navigation";

export const HEADER_HREF = {
  home: "/",
} as const;

/** Keep published menu IDs lazy. Configured menus provide their own components. */
export type HeaderNavIcon = NavigationIcon | SiteNavigationIconId;

export interface HeaderNavChildItem {
  /** Optional heading starting a group or the single card beside the link groups. */
  presentation?:
    | { type: "group"; heading: string }
    | { type: "featured"; image?: string };
  description?: string;
  href: string;
  icon?: HeaderNavIcon;
  id: string;
  isOpenInNewTab?: boolean;
  label: string;
}

export interface HeaderNavItem extends HeaderNavChildItem {
  items?: HeaderNavChildItem[];
}

/** A bottom-bar tab that opens a plugin's panel instead of a page. */
export interface HeaderNavActionItem {
  action: NavItemAction;
  icon?: HeaderNavIcon;
  id: string;
  label: string;
}

/** A bottom-bar tab: a link, or an action that opens a panel. */
export type MobileNavBarItem = HeaderNavActionItem | HeaderNavChildItem;

/** Whether a bottom-bar tab opens a panel rather than a page. */
export const isHeaderNavAction = (
  item: MobileNavBarItem,
): item is HeaderNavActionItem => "action" in item;

/** The bottom-bar tabs that link to a page. */
export const bottomBarLinks = (
  items: readonly MobileNavBarItem[],
): HeaderNavChildItem[] =>
  items.filter((item): item is HeaderNavChildItem => !isHeaderNavAction(item));

export type HeaderNavTranslate = (key: string) => string | undefined;

const headerNavChildFrom = (
  link: NavigationDropdownLinkConfig,
  id: string,
  translate: HeaderNavTranslate,
): HeaderNavChildItem => {
  const description =
    link.description === undefined ? undefined : translate(link.description);

  const layout = link.presentation;
  const presentation =
    layout?.type === "group"
      ? { ...layout, heading: translate(layout.heading) ?? layout.heading }
      : layout;

  return {
    ...(presentation ? { presentation } : {}),
    href: link.href,
    id,
    label: translate(link.title) ?? link.title,
    ...(description ? { description } : {}),
    ...(link.icon ? { icon: link.icon } : {}),
    ...(link.isOpenInNewTab ? { isOpenInNewTab: true } : {}),
  };
};

/**
 * The configured header as display models: links translated from their keys,
 * and plugins' items through `resolveItem` (an item it cannot show is left
 * out). Ids are positions (`0`, `0.1`), stable for the same config.
 */
export const headerNavItemsFrom = ({
  items,
  resolveItem,
  translate,
}: {
  items:
    | readonly (NavigationHeaderItemConfig | NavigationItemConfig)[]
    | undefined;
  resolveItem?: (
    ref: NavigationItemConfig["item"],
    id: string,
  ) => HeaderNavChildItem | null;
  translate: HeaderNavTranslate;
}): HeaderNavItem[] => {
  const entryOf = (
    link: NavigationItemConfig | NavigationDropdownLinkConfig,
    id: string,
  ): HeaderNavChildItem[] => {
    if (!isNavigationItemConfig(link)) {
      return [headerNavChildFrom(link, id, translate)];
    }
    const entry = resolveItem?.(link.item, id);

    return entry ? [entry] : [];
  };

  return (items ?? []).flatMap((item, index) => {
    const id = String(index);
    const [entry] = entryOf(item, id);
    if (!entry) return [];
    const children = isNavigationItemConfig(item)
      ? []
      : (item.items ?? []).flatMap((child, childIndex) =>
          entryOf(child, `${id}.${String(childIndex)}`),
        );

    return [children.length > 0 ? { ...entry, items: children } : entry];
  });
};

export const visibleHeaderNavCount = ({
  availableWidth,
  gap,
  itemWidths,
  moreWidth,
}: {
  availableWidth: number;
  gap: number;
  itemWidths: readonly number[];
  moreWidth: number;
}): number => {
  const totalWidth = itemWidths.reduce(
    (sum, width, index) => sum + width + (index > 0 ? gap : 0),
    0,
  );
  if (totalWidth <= availableWidth) return itemWidths.length;

  let usedWidth = moreWidth;
  let count = 0;
  for (const width of itemWidths) {
    if (usedWidth + gap + width > availableWidth) break;
    usedWidth += gap + width;
    count += 1;
  }

  return count;
};
