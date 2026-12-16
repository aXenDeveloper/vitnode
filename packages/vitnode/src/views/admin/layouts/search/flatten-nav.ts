import type { NavAdminParent } from "../sidebar/nav/nav-model";

import { normalizeUrl } from "../normalize-url";
import { scoreAdminSearchItem } from "./rank";

/** One row of the AdminCP palette: a page, a debug section or a setting screen. */
export interface AdminSearchNavItem {
  /** The same row's title in the other installed languages, for the "found as" hint. */
  altTitles?: { locale: string; title: string }[];
  /** One line on what the screen is for, shown under the active row. */
  description?: string;
  /** Every language's description, lower-cased - matched last. */
  descriptionText?: string;
  groupTitle: string;
  href: string;
  icon?: React.ReactNode;
  isOpenInNewTab?: boolean;
  /** Synonyms in every language ("smtp", "redis", "ban"), lower-cased. */
  keywordText?: string;
  parentTitle?: string;
  /** Title, parent and group in every language, lower-cased. */
  searchText: string;
  title: string;
  /** Every language's title, lower-cased; defaults to `title`. */
  titleText?: string;
}

export const flattenAdminNav = (
  nav: NavAdminParent[],
): AdminSearchNavItem[] => {
  const items: AdminSearchNavItem[] = [];
  const seen = new Set<string>();

  const push = (item: Omit<AdminSearchNavItem, "searchText">) => {
    const key = normalizeUrl(item.href);
    if (seen.has(key)) return;
    seen.add(key);

    items.push({
      ...item,
      searchText: buildSearchText([
        item.title,
        item.parentTitle,
        item.groupTitle,
      ]),
    });
  };

  for (const group of nav) {
    for (const item of group.items) {
      if (item.items?.length) {
        for (const subItem of item.items) {
          push({
            groupTitle: group.title,
            href: subItem.href,
            icon: subItem.icon ?? item.icon,
            isOpenInNewTab: subItem.isOpenInNewTab,
            parentTitle: item.title,
            title: subItem.title,
          });
        }

        continue;
      }

      push({
        groupTitle: group.title,
        href: item.href,
        icon: item.icon,
        isOpenInNewTab: item.isOpenInNewTab,
        title: item.title,
      });
    }
  }

  return items;
};

export const buildSearchText = (parts: (string | undefined)[]): string =>
  [
    ...new Set(
      parts
        .filter((part): part is string => Boolean(part))
        .map(part => part.toLowerCase()),
    ),
  ].join(" ");

/** Whether `query` finds the row at all; see {@link scoreAdminSearchItem}. */
export const matchesAdminNavItem = (
  item: AdminSearchNavItem,
  query: string,
): boolean => scoreAdminSearchItem(item, query) > 0;
