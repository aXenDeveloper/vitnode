import type { ContentTagChoice } from "@vitnode/api/content";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { contentTagKey } from "@vitnode/api/content/tags/normalize";
import React from "react";
import { useDebouncedCallback } from "use-debounce";

import { contentTagPickerQueryOptions } from "./tags-query";

/** The "Suggest …" row: not a tag yet, so it has no id. */
export interface SuggestOption extends ContentTagChoice {
  suggest: true;
}

export type PickerOption = ContentTagChoice | SuggestOption;

const SUGGEST_ID = -1;

export const isSuggestOption = (item: PickerOption): item is SuggestOption =>
  "suggest" in item;

/** The "Suggest …" row for `label`, or `null` when one of `tags` already names it. */
export const suggestOptionFor = (
  label: string,
  tags: readonly ContentTagChoice[],
): null | SuggestOption => {
  const key = contentTagKey(label);
  if (tags.some(tag => contentTagKey(tag.label) === key)) return null;

  return { id: SUGGEST_ID, label, slug: "", suggest: true };
};

/** What is typed in the field and the tags the server finds for it. */
export const useTagSearch = ({ disabled }: { disabled?: boolean }) => {
  const [search, setSearch] = React.useState("");
  const [inputValue, setInputValue] = React.useState("");
  const { data, isError, isFetching, isPending, isPlaceholderData, refetch } =
    useQuery({
      ...contentTagPickerQueryOptions({ search }),
      enabled: !disabled,
      placeholderData: keepPreviousData,
    });
  const updateSearch = useDebouncedCallback((next: string) => {
    setSearch(next.trim());
  }, 200);
  const typed = inputValue.trim();
  const canSuggest = data?.canSuggest === true;

  return {
    canSuggest,
    // Only once the list answers for what is typed, so the "Suggest …" row
    // never flickers in before an exact match arrives.
    canSuggestTyped:
      canSuggest &&
      typed !== "" &&
      search === typed &&
      !isPending &&
      !isPlaceholderData,
    changeInput: (next: string) => {
      setInputValue(next);
      updateSearch(next);
    },
    clearInput: () => {
      setInputValue("");
    },
    clearSearch: () => {
      setSearch("");
    },
    /** The first load failed, so there is nothing to show. */
    hasFailed: isError && !data,
    inputValue,
    isEmpty: data?.empty === true,
    isFetching,
    isPending,
    retry: () => {
      void refetch();
    },
    /** Drops the text and the search that still waits for the typing to stop. */
    reset: () => {
      setInputValue("");
      updateSearch.cancel();
      setSearch("");
    },
    tags: data?.tags ?? [],
    typed,
  };
};

export type TagSearch = ReturnType<typeof useTagSearch>;

/**
 * The rows of the open list. A picked tag keeps its row until it has folded
 * away, a removed one unfolds, and the list stays as it was while the popup
 * fades out.
 */
export const useTagRows = ({
  chosenIds,
  full,
  suggestOption,
  tags,
}: {
  chosenIds: ReadonlySet<number>;
  /** Nothing can be picked at the limit. */
  full: boolean;
  suggestOption: null | SuggestOption;
  /** Every loaded tag, chosen ones included. */
  tags: readonly ContentTagChoice[];
}) => {
  // The rows on screen when the popup started closing: picking from a search
  // clears it, and the full list must not flash in while the popup fades out.
  const [closing, setClosing] = React.useState<null | {
    items: PickerOption[];
    listed: readonly ContentTagChoice[];
  }>(null);
  // Tags just picked from the open list: their rows are still folding away.
  const [leavingIds, setLeavingIds] = React.useState<readonly number[]>([]);
  // Tags just removed from the field: their rows are unfolding in the list.
  const [enteringIds, setEnteringIds] = React.useState<readonly number[]>([]);

  const suggested = suggestOption ? [suggestOption] : [];
  const items: PickerOption[] =
    closing?.items ??
    (full ? [] : [...tags.filter(tag => !chosenIds.has(tag.id)), ...suggested]);
  // Every loaded tag, chosen ones included, so the legend stays put on a pick.
  const listed = closing?.listed ?? (full ? [] : tags);
  const shownIds = new Set(items.map(tag => tag.id));
  const leaving = new Set(leavingIds);
  // The options in list order, with each leaving row still in its old place.
  const rows: PickerOption[] =
    closing || items.length === 0
      ? items
      : [
          ...listed.filter(tag => shownIds.has(tag.id) || leaving.has(tag.id)),
          ...suggested,
        ];

  const settle = () => {
    setLeavingIds([]);
    setEnteringIds([]);
  };

  return {
    enteringIds: new Set(enteringIds),
    /** Keeps the current rows while the popup fades out. */
    freeze: () => {
      setClosing({ items, listed });
      settle();
    },
    items,
    listed,
    onEntered: (id: number) => {
      setEnteringIds(ids => ids.filter(entry => entry !== id));
    },
    onLeft: (id: number) => {
      setLeavingIds(ids => ids.filter(entry => entry !== id));
    },
    /** Folds away the rows of tags just picked and unfolds those just removed. */
    move: (pickedIds: ReadonlySet<number>) => {
      setLeavingIds(ids => [
        ...ids.filter(id => pickedIds.has(id)),
        ...[...pickedIds].filter(id => shownIds.has(id)),
      ]);
      setEnteringIds(ids => [
        ...ids.filter(id => !pickedIds.has(id)),
        ...[...chosenIds].filter(id => !pickedIds.has(id)),
      ]);
    },
    /** Shows the live rows again. */
    release: () => {
      setClosing(null);
      settle();
    },
    rows,
    shownIds,
  };
};

export type TagRows = ReturnType<typeof useTagRows>;
