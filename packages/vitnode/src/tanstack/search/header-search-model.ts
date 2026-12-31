import type { ContentTagSummary } from "@vitnode/api/content";

import type { SearchSource, SearchSourceItem } from "./sources";

const RECENT_SEARCHES_KEY = "vitnode-search-recent";
const MAX_RECENT_SEARCHES = 5;

export interface HeaderSearchItem {
  context: null | string;
  createdAt: Date | string;
  excerpt: string;
  id: number;
  image: null | { url: string };
  itemId: string;
  itemType: string;
  title: string;
  url: string;
}

export type HeaderSearchEntry =
  | { id: string; item: HeaderSearchItem; kind: "item" }
  | { id: string; item: SearchSourceItem; kind: "source"; source: SearchSource }
  | { id: string; kind: "see-all" }
  | { id: string; kind: "tag"; tag: ContentTagSummary & { count: number } };

export interface SearchSourceGroup {
  entries: Extract<HeaderSearchEntry, { kind: "source" }>[];
  source: SearchSource;
}

export const isInternalPath = (url: string): boolean =>
  url.startsWith("/") && !/^[\\/][\\/]/.test(url) && !url.includes("\\");

export const searchPageHref = (term: string): string =>
  `/search?${new URLSearchParams({ search: term }).toString()}`;

export const optionId = (id: string) => `header-search-option-${id}`;

export const readRecentSearches = (): string[] => {
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCHES_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];

    return Array.isArray(parsed)
      ? parsed
          .filter(entry => typeof entry === "string")
          .slice(0, MAX_RECENT_SEARCHES)
      : [];
  } catch {
    return [];
  }
};

export const rememberRecentSearch = (term: string) => {
  try {
    window.localStorage.setItem(
      RECENT_SEARCHES_KEY,
      JSON.stringify(
        [term, ...readRecentSearches().filter(entry => entry !== term)].slice(
          0,
          MAX_RECENT_SEARCHES,
        ),
      ),
    );
  } catch {
    return;
  }
};
