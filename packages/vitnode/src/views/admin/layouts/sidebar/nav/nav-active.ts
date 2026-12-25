import type { AdminNavItem, AdminNavSubItem } from "./nav-model";

import { normalizeUrl } from "../../normalize-url";

export const isPathnameUnderHref = (
  pathname: string,
  href: string,
): boolean => {
  const normalizedPathname = normalizeUrl(pathname);
  const normalizedHref = normalizeUrl(href);

  return (
    normalizedPathname === normalizedHref ||
    normalizedPathname.startsWith(`${normalizedHref}/`)
  );
};

/** Whether this exact entry is the page being shown. */
export const isNavItemActive = (pathname: string, href: string): boolean =>
  normalizeUrl(pathname) === normalizeUrl(href);

/**
 * The sub-item the current pathname belongs to, or `null`. The longest match
 * wins: `/admin/core/users` and `/admin/core/users/roles` are siblings in the
 * sidebar, and on the second both are "under" the pathname.
 */
export const activeChildHref = (
  pathname: string,
  items: readonly AdminNavSubItem[],
): null | string =>
  items.reduce<null | string>((best, item) => {
    if (!isPathnameUnderHref(pathname, item.href)) return best;
    if (best === null) return item.href;

    return normalizeUrl(item.href).length > normalizeUrl(best).length
      ? item.href
      : best;
  }, null);

/** Where the visitor is, relative to one rendered entry. */
export const navItemActivity = (
  pathname: string,
  item: Pick<AdminNavItem, "href" | "items">,
): {
  activeChild: null | string;
  hasActiveChild: boolean;
  isActive: boolean;
} => {
  const activeChild = activeChildHref(pathname, item.items ?? []);

  return {
    activeChild,
    hasActiveChild: activeChild !== null,
    isActive: isNavItemActive(pathname, item.href),
  };
};

/**
 * The search string a sidebar link carries over: the params it keeps, while a
 * sibling page under the same folder is open. Empty anywhere else, since the
 * same param can mean something different there.
 */
export const keptNavSearch = ({
  href,
  keepSearch,
  pathname,
  search,
}: {
  href: string;
  keepSearch: readonly string[] | undefined;
  pathname: string;
  search: string;
}): string => {
  const folder = href.slice(0, href.lastIndexOf("/"));
  if (!keepSearch || !search || !isPathnameUnderHref(pathname, folder)) {
    return "";
  }
  const current = new URLSearchParams(search);
  const kept = new URLSearchParams();
  for (const name of keepSearch) {
    const value = current.get(name);
    if (value !== null) kept.set(name, value);
  }

  return kept.size > 0 ? `?${kept.toString()}` : "";
};
