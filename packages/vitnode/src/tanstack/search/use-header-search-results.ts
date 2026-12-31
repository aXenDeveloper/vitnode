import { keepPreviousData, useQueries, useQuery } from "@tanstack/react-query";

import {
  searchHighlightPattern,
  searchHighlightWords,
} from "@/views/search/search-highlight";
import { MIN_SEARCH_TERM_LENGTH } from "@/views/search/search-params";
import {
  SEARCH_SUGGEST_MIN_LENGTH,
  searchPopularQueryOptions,
  searchSuggestQueryOptions,
} from "@/views/search/search-suggest-query";

import type {
  HeaderSearchEntry,
  HeaderSearchItem,
  SearchSourceGroup,
} from "./header-search-model";
import type { SearchSource, SearchSourceItem } from "./sources";

import { useLocale } from "../i18n/locale";
import { isInternalPath } from "./header-search-model";
import { getSearchSources, searchSourceQueryOptions } from "./sources";

/** Suggestions, popular content and every source's results for one term. */
const useHeaderSearchQueries = ({
  canSuggest,
  open,
  term,
}: {
  canSuggest: boolean;
  open: boolean;
  term: string;
}) => {
  const locale = useLocale();
  const placeholderData = canSuggest ? keepPreviousData : undefined;
  const suggestions = useQuery({
    ...searchSuggestQueryOptions({ locale, term }),
    enabled: canSuggest,
    placeholderData,
  });
  const popular = useQuery({
    ...searchPopularQueryOptions({ locale }),
    enabled: open,
  });
  const sources = getSearchSources();
  const sourceResults = useQueries({
    queries: sources.map(source => ({
      ...searchSourceQueryOptions({ locale, source, term }),
      enabled: canSuggest,
      placeholderData,
    })),
  });

  return { popular, sourceResults, sources, suggestions };
};

interface FoundContent {
  items?: HeaderSearchItem[];
  /** Tags in use on what this viewer may read; each opens the filtered search. */
  tags?: Extract<HeaderSearchEntry, { kind: "tag" }>["tag"][];
}

interface SearchAnswer {
  data?: unknown;
  isError: boolean;
  isFetching: boolean;
  isPending: boolean;
}

/** Whether the panel waits for its first results, and whether a read failed. */
const loadStateOf = ({
  canSuggest,
  isEmpty,
  isSuggesting,
  popular,
  sourceResults,
  suggestions,
}: {
  canSuggest: boolean;
  /** Neither the suggestions nor a source has anything to show yet. */
  isEmpty: boolean;
  isSuggesting: boolean;
  popular: SearchAnswer;
  sourceResults: readonly SearchAnswer[];
  suggestions: SearchAnswer;
}) => {
  if (!isSuggesting) {
    return {
      hasFailed: popular.isError,
      isError: popular.isError,
      isLoading: popular.isPending,
    };
  }
  // Without an answer, it is loading or waits for the debounced term.
  const isAwaited = ({ data, isFetching }: SearchAnswer) =>
    !data && (isFetching || !canSuggest);

  return {
    hasFailed:
      suggestions.isError || sourceResults.some(result => result.isError),
    /** The suggestions themselves could not be loaded. */
    isError: suggestions.isError,
    isLoading:
      isAwaited(suggestions) || (isEmpty && sourceResults.some(isAwaited)),
  };
};

/** The first result whose title starts with what was typed. */
const completionOf = <T extends { title: string }>(
  query: string,
  results: readonly T[],
): T | undefined =>
  query.length > 0
    ? results.find(item =>
        item.title.toLowerCase().startsWith(query.toLowerCase()),
      )
    : undefined;

/** The sources that found something, each with its results as entries. */
const sourceGroupsOf = (
  sources: readonly SearchSource[],
  results: readonly { data?: readonly SearchSourceItem[] }[],
): SearchSourceGroup[] =>
  sources
    .map((source, index) => ({
      entries: (results[index]?.data ?? [])
        .filter(item => isInternalPath(item.url))
        .map(item => ({
          id: `source-${source.id}-${item.id}`,
          item,
          kind: "source" as const,
          source,
        })),
      source,
    }))
    .filter(group => group.entries.length > 0);

/** Every option in the order it is drawn. */
const entriesOf = ({
  canSeeAll,
  items,
  leadingGroups,
  tagEntries,
  trailingGroups,
}: {
  canSeeAll: boolean;
  items: readonly HeaderSearchItem[];
  leadingGroups: readonly SearchSourceGroup[];
  tagEntries: readonly HeaderSearchEntry[];
  trailingGroups: readonly SearchSourceGroup[];
}): HeaderSearchEntry[] => [
  ...leadingGroups.flatMap(group => group.entries),
  ...items.map(item => ({
    id: `item-${item.id}`,
    item,
    kind: "item" as const,
  })),
  ...tagEntries,
  ...trailingGroups.flatMap(group => group.entries),
  ...(canSeeAll ? [{ id: "see-all", kind: "see-all" as const }] : []),
];

/**
 * What the header search shows for `query`: popular content until it is long
 * enough to suggest, then suggestions for the debounced `term`. `entries` is
 * every option in the order it is drawn, which the arrow keys follow.
 */
export const useHeaderSearchResults = ({
  firstSourceId,
  open,
  query,
  term,
}: {
  /** The source shown above the suggestions; the others follow them. */
  firstSourceId?: string;
  open: boolean;
  query: string;
  term: string;
}) => {
  const trimmedQuery = query.trim();
  const trimmedTerm = term.trim();
  const isSuggesting = trimmedQuery.length >= SEARCH_SUGGEST_MIN_LENGTH;
  const canSuggest =
    open && isSuggesting && trimmedTerm.length >= SEARCH_SUGGEST_MIN_LENGTH;
  const { popular, sourceResults, sources, suggestions } =
    useHeaderSearchQueries({ canSuggest, open, term: trimmedTerm });

  const found: FoundContent | undefined = isSuggesting
    ? suggestions.data
    : { items: popular.data };
  const items = (found?.items ?? []).filter(item => isInternalPath(item.url));
  const tagEntries = (found?.tags ?? []).map(tag => ({
    id: `tag-${tag.id}`,
    kind: "tag" as const,
    tag,
  }));
  const sourceGroups = isSuggesting
    ? sourceGroupsOf(sources, sourceResults)
    : [];
  const leadingGroups = sourceGroups.filter(
    group => group.source.id === firstSourceId,
  );
  const trailingGroups = sourceGroups.filter(
    group => group.source.id !== firstSourceId,
  );
  const sourceEntries = sourceGroups.flatMap(group => group.entries);
  const resultCount = items.length + sourceEntries.length + tagEntries.length;
  const entries = entriesOf({
    canSeeAll: trimmedQuery.length >= MIN_SEARCH_TERM_LENGTH,
    items,
    leadingGroups,
    tagEntries,
    trailingGroups,
  });

  return {
    /** The result **Tab** completes the query to. */
    completion: isSuggesting
      ? completionOf<{ title: string }>(query, [
          ...items,
          ...sourceEntries.map(entry => entry.item),
        ])
      : undefined,
    entries,
    hasItems: items.length > 0,
    ...loadStateOf({
      canSuggest,
      isEmpty: items.length === 0 && sourceEntries.length === 0,
      isSuggesting,
      popular,
      sourceResults,
      suggestions,
    }),
    isSuggesting,
    leadingGroups,
    /** Marks the searched words in the results. */
    pattern: isSuggesting
      ? searchHighlightPattern(searchHighlightWords(trimmedTerm))
      : null,
    resultCount,
    tagEntries,
    trailingGroups,
  };
};

export type HeaderSearchResults = ReturnType<typeof useHeaderSearchResults>;
