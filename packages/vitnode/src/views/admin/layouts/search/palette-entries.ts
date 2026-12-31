import type { AdminSearchNavItem } from "./flatten-nav";
import type { AdminSearchUser } from "./search-users";

import { normalizeUrl } from "../normalize-url";
import { MAX_SEARCH_RESULTS } from "./constants";
import { rankAdminSearchItems } from "./rank";
import { splitResultBudget } from "./split-results";

export type PaletteEntry =
  | { id: string; item: AdminSearchNavItem; kind: "page" }
  | { id: string; kind: "user"; user: AdminSearchUser };

export interface PaletteEntryGroups {
  pageEntries: PaletteEntry[];
  recentEntries: PaletteEntry[];
  userEntries: PaletteEntry[];
}

const pageEntry = (item: AdminSearchNavItem): PaletteEntry => ({
  id: `page-${normalizeUrl(item.href)}`,
  item,
  kind: "page",
});

const startingEntries = (
  items: AdminSearchNavItem[],
  recentHrefs: string[],
): PaletteEntryGroups => {
  const byHref = new Map(items.map(item => [normalizeUrl(item.href), item]));
  const recent = recentHrefs.flatMap(href => {
    const item = byHref.get(normalizeUrl(href));

    return item ? [pageEntry(item)] : [];
  });
  const recentIds = new Set(recent.map(entry => entry.id));

  return {
    pageEntries: items
      .map(pageEntry)
      .filter(entry => !recentIds.has(entry.id))
      .slice(0, MAX_SEARCH_RESULTS - recent.length),
    recentEntries: recent,
    userEntries: [],
  };
};

/** The recent pages and a few to jump to, or what matches `query`, ranked. */
export const paletteEntryGroups = ({
  items,
  query,
  recentHrefs,
  users = [],
}: {
  items: AdminSearchNavItem[];
  query: string;
  recentHrefs: string[];
  users?: AdminSearchUser[];
}): PaletteEntryGroups => {
  if (!query) return startingEntries(items, recentHrefs);

  const ranked = rankAdminSearchItems(items, query);
  const share = splitResultBudget({
    budget: MAX_SEARCH_RESULTS,
    navCount: ranked.length,
    usersCount: users.length,
  });

  return {
    pageEntries: ranked.slice(0, share.nav).map(pageEntry),
    recentEntries: [],
    userEntries: users.slice(0, share.users).map((user): PaletteEntry => ({
      id: `user-${user.id}`,
      kind: "user",
      user,
    })),
  };
};

/** The title that finishes what was typed, when the first page starts with it. */
export const paletteCompletion = (
  query: string,
  topPage: PaletteEntry | undefined,
): string | undefined =>
  query.length > 0 &&
  topPage?.kind === "page" &&
  topPage.item.title.toLowerCase().startsWith(query.toLowerCase())
    ? topPage.item.title
    : undefined;
