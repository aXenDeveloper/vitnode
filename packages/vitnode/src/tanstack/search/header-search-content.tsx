import { ClockIcon, MagnifyingGlassIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useDebouncedCallback } from "use-debounce";
import { useTranslations } from "use-intl";

import { contentTagSearchHref } from "@/components/tags/tag-href";
import { AutoHeight } from "@/components/ui/auto-height";
import { Kbd } from "@/components/ui/kbd";
import { SearchKeyHints } from "@/views/search/search-key-hints";
import {
  recordSearchPopularity,
  SEARCH_SUGGEST_DEBOUNCE_MS,
} from "@/views/search/search-suggest-query";

import type { HeaderSearchEntry } from "./header-search-model";

import { RouteMessages } from "../i18n/route-messages";
import { headerSearchNamespaces } from "./header-search-messages";
import {
  optionId,
  readRecentSearches,
  rememberRecentSearch,
  searchPageHref,
} from "./header-search-model";
import { HeaderSearchResultsPanel } from "./header-search-results";
import { useHeaderSearchResults } from "./use-header-search-results";

export { prepareHeaderSearch } from "./header-search-messages";

/** The search field, with the rest of the completed title after the caret. */
const SearchField = ({
  activeOptionId,
  expanded,
  ghost,
  listId,
  onChange,
  onKeyDown,
  query,
  ref,
}: {
  activeOptionId: string | undefined;
  expanded: boolean;
  /** What **Tab** would add to `query`. */
  ghost: string;
  listId: string;
  onChange: (query: string) => void;
  onKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => void;
  query: string;
  ref: React.Ref<HTMLInputElement>;
}) => {
  const t = useTranslations("core.search");
  const tGlobal = useTranslations("core.global");

  return (
    <div className="flex h-14 items-center gap-3 px-4 sm:h-16 sm:px-5">
      <MagnifyingGlassIcon
        aria-hidden
        className="text-muted-foreground size-5 shrink-0 sm:size-6"
        weight="duotone"
      />
      <div className="relative min-w-0 flex-1">
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 flex items-center overflow-hidden text-lg whitespace-pre sm:text-xl"
        >
          <span className="invisible">{query}</span>
          <span className="text-muted-foreground/50">{ghost}</span>
        </span>
        <input
          aria-activedescendant={activeOptionId}
          aria-autocomplete="both"
          aria-controls={listId}
          aria-expanded={expanded}
          aria-label={t("dialog.label")}
          autoComplete="off"
          // The dialog opens from the search button or its shortcut, to type here.
          // react-doctor-disable-next-line react-doctor/no-autofocus
          autoFocus
          className="placeholder:text-muted-foreground relative w-full bg-transparent text-lg outline-none sm:text-xl"
          maxLength={100}
          onChange={event => onChange(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={tGlobal("search_placeholder")}
          ref={ref}
          role="combobox"
          spellCheck={false}
          type="text"
          value={query}
        />
      </div>
      {ghost && (
        <span className="text-muted-foreground flex shrink-0 items-center gap-1.5 text-xs max-sm:hidden">
          <Kbd>Tab</Kbd>
          {t("dialog.complete")}
        </span>
      )}
    </div>
  );
};

const RecentSearches = ({
  onSelect,
  recent,
}: {
  onSelect: (query: string) => void;
  recent: readonly string[];
}) => {
  const t = useTranslations("core.search");

  return (
    <div className="flex flex-wrap items-center gap-1.5 border-t px-4 py-3 sm:px-5">
      <ClockIcon
        aria-label={t("dialog.recent")}
        className="text-muted-foreground size-3.5"
        role="img"
        weight="duotone"
      />
      {recent.map(entry => (
        <button
          className="text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:ring-ring h-7 max-w-full cursor-pointer truncate rounded-full px-2.5 text-sm focus-visible:ring-2 focus-visible:outline-none pointer-coarse:h-11"
          key={entry}
          onClick={() => {
            onSelect(entry);
          }}
          type="button"
        >
          {entry}
        </button>
      ))}
    </div>
  );
};

/** Where an entry leads. */
const entryHref = (entry: HeaderSearchEntry, query: string): string => {
  switch (entry.kind) {
    case "item":
    case "source":
      return entry.item.url;
    case "see-all":
      return searchPageHref(query);
    case "tag":
      return contentTagSearchHref([entry.tag.slug]);
  }
};

const HeaderSearchMorph = ({
  firstSourceId,
  onNavigate,
  open,
}: {
  firstSourceId?: string;
  onNavigate: (href: string) => void;
  open: boolean;
}) => {
  const t = useTranslations("core.search");
  const listId = React.useId();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [query, setQuery] = React.useState("");
  const [term, setTerm] = React.useState("");
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [recent] = React.useState(readRecentSearches);
  const debounceTerm = useDebouncedCallback(
    setTerm,
    SEARCH_SUGGEST_DEBOUNCE_MS,
  );

  const trimmedQuery = query.trim();
  const results = useHeaderSearchResults({ firstSourceId, open, query, term });
  const { completion, entries, isLoading, isSuggesting, resultCount } = results;
  const activePosition = Math.max(0, Math.min(activeIndex, entries.length - 1));
  const activeEntry = entries[activePosition];

  const ghost = completion ? completion.title.slice(query.length) : "";

  const changeQuery = (value: string) => {
    setQuery(value);
    setActiveIndex(0);
    debounceTerm(value);
  };

  const select = (entry: HeaderSearchEntry) => {
    debounceTerm.cancel();
    if (trimmedQuery) rememberRecentSearch(trimmedQuery);

    if (entry.kind === "item") {
      void recordSearchPopularity({
        itemId: entry.item.itemId,
        itemType: entry.item.itemType,
        signal: "click",
      });
    }
    onNavigate(entryHref(entry, trimmedQuery));
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    // Enter and arrows confirm or move an IME candidate while composing.
    if (event.nativeEvent.isComposing) return;
    const atEnd = event.currentTarget.selectionStart === query.length;
    const accepts =
      (event.key === "Tab" && !event.shiftKey) ||
      (event.key === "ArrowRight" && atEnd);

    if (accepts && completion) {
      event.preventDefault();
      changeQuery(completion.title);

      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      const last = entries.length - 1;
      const next = Math.max(0, Math.min(activePosition + step, last));
      setActiveIndex(next);
      document
        .getElementById(`${listId}-${optionId(entries[next]?.id ?? "")}`)
        ?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter" && activeEntry) {
      event.preventDefault();
      select(activeEntry);
    }
  };

  const optionProps = (
    entry: HeaderSearchEntry,
  ): React.HTMLAttributes<HTMLDivElement> => ({
    "aria-selected": activeEntry?.id === entry.id,
    id: `${listId}-${optionId(entry.id)}`,
    onClick: () => select(entry),
    onMouseMove: () => setActiveIndex(entries.indexOf(entry)),
    role: "option",
  });

  const showRecent = !isSuggesting && recent.length > 0;
  const expanded =
    isLoading || entries.length > 0 || isSuggesting || results.isError;

  return (
    <div className="bg-muted text-popover-foreground ring-border flex flex-col rounded-xl p-1 shadow-xl ring-1">
      <div className="bg-popover ring-border overflow-hidden rounded-lg shadow-xs ring-1">
        <SearchField
          activeOptionId={
            activeEntry ? `${listId}-${optionId(activeEntry.id)}` : undefined
          }
          expanded={expanded}
          ghost={ghost}
          listId={listId}
          onChange={changeQuery}
          onKeyDown={handleKeyDown}
          query={query}
          ref={inputRef}
        />

        <div aria-live="polite" className="sr-only">
          {isLoading ? t("loading") : t("dialog.count", { count: resultCount })}
        </div>

        {showRecent && (
          <RecentSearches
            onSelect={entry => {
              changeQuery(entry);
              inputRef.current?.focus();
            }}
            recent={recent}
          />
        )}

        <AutoHeight open={expanded}>
          <HeaderSearchResultsPanel
            activeId={activeEntry?.id}
            listId={listId}
            optionProps={optionProps}
            results={results}
            term={trimmedQuery}
          />
        </AutoHeight>
      </div>

      <SearchKeyHints
        labels={{
          close: t("dialog.close"),
          keyDown: t("dialog.key_down"),
          keyEnter: t("dialog.key_enter"),
          keyUp: t("dialog.key_up"),
          navigate: t("dialog.navigate"),
          open: t("dialog.open"),
        }}
      />
    </div>
  );
};

export const HeaderSearchContent = ({
  firstSourceId,
  onNavigate,
  open,
}: {
  firstSourceId?: string;
  onNavigate: (href: string) => void;
  open: boolean;
}) => (
  <RouteMessages namespaces={headerSearchNamespaces()}>
    <HeaderSearchMorph
      firstSourceId={firstSourceId}
      onNavigate={onNavigate}
      open={open}
    />
  </RouteMessages>
);
