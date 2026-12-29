import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import type { ContentTagSummary } from "@vitnode/api/content";

import {
  ArrowRightIcon,
  ClockIcon,
  HashIcon,
  MagnifyingGlassIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { useQueries, useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import React from "react";
import { useDebouncedCallback } from "use-debounce";
import { useTranslations } from "use-intl";

import { DateFormat } from "@/components/date-format";
import { contentTagSearchHref } from "@/components/tags/tag-href";
import { AutoHeight } from "@/components/ui/auto-height";
import { Button } from "@/components/ui/button";
import { DialogClose } from "@/components/ui/dialog-surface";
import { DynamicIcon } from "@/components/ui/dynamic-icon";
import { Kbd } from "@/components/ui/kbd";
import { Skeleton } from "@/components/ui/skeleton";
import { getSearchTypeRenderer } from "@/views/search/registry";
import {
  searchHighlightPattern,
  searchHighlightWords,
  searchSnippetAround,
} from "@/views/search/search-highlight";
import { SearchHighlightText } from "@/views/search/search-highlight-text";
import { SearchKeyHints } from "@/views/search/search-key-hints";
import { MIN_SEARCH_TERM_LENGTH } from "@/views/search/search-params";
import {
  recordSearchPopularity,
  SEARCH_SUGGEST_DEBOUNCE_MS,
  SEARCH_SUGGEST_MIN_LENGTH,
  searchPopularQueryOptions,
  searchSuggestQueryOptions,
} from "@/views/search/search-suggest-query";

import { useLocale } from "../i18n/locale";
import { RouteMessages } from "../i18n/route-messages";
import {
  acceptsSearchCompletion,
  isSearchCompletion,
  MAX_HEADER_QUERY,
} from "./header-search-completion";
import { headerSearchNamespaces } from "./header-search-messages";
import {
  getSearchSources,
  type SearchSource,
  type SearchSourceItem,
  searchSourceQueryOptions,
} from "./sources";

export { prepareHeaderSearch } from "./header-search-messages";

type SearchSourceLabelTranslator = (key: string) => string;

const RECENT_SEARCHES_KEY = "vitnode-search-recent";
const MAX_RECENT_SEARCHES = 5;
const EXCERPT_LENGTH = 120;
const SKELETON_ROWS = ["a", "b", "c"];

interface HeaderSearchItem {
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

type HeaderSearchEntry =
  | { id: string; item: HeaderSearchItem; kind: "item" }
  | { id: string; item: SearchSourceItem; kind: "source"; source: SearchSource }
  | { id: string; kind: "see-all" }
  | { id: string; kind: "tag"; tag: ContentTagSummary & { count: number } };

interface SearchSourceGroup {
  entries: Extract<HeaderSearchEntry, { kind: "source" }>[];
  source: SearchSource;
}

const isInternalPath = (url: string): boolean =>
  url.startsWith("/") && !/^[\\/][\\/]/.test(url) && !url.includes("\\");

const searchPageHref = (term: string): string =>
  `/search?${new URLSearchParams({ search: term }).toString()}`;

const optionId = (id: string) => `header-search-option-${id}`;

const readRecentSearches = (): string[] => {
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

const rememberRecentSearch = (term: string) => {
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

const IconThumbnail = ({ icon: Icon }: { icon: PhosphorIcon }) => (
  <span className="bg-muted text-muted-foreground flex size-10 shrink-0 items-center justify-center rounded-md">
    <Icon aria-hidden className="size-4" weight="duotone" />
  </span>
);

const SourceItemThumbnail = ({
  fallback: FallbackIcon,
  item,
}: {
  fallback: PhosphorIcon;
  item: SearchSourceItem;
}) => {
  if (!item.icon) return <IconThumbnail icon={FallbackIcon} />;

  return (
    <span
      aria-hidden
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-md",
        !item.color && "bg-muted text-muted-foreground",
      )}
      style={
        item.color
          ? {
              backgroundColor: `color-mix(in oklab, ${item.color} 14%, transparent)`,
              color: item.color,
            }
          : undefined
      }
    >
      <DynamicIcon
        className="size-4"
        fallback={
          <FallbackIcon aria-hidden className="size-4" weight="duotone" />
        }
        name={item.icon}
      />
    </span>
  );
};

const ItemThumbnail = ({ item }: { item: HeaderSearchItem }) => {
  if (item.image) {
    return (
      <img
        alt=""
        className="bg-muted size-10 shrink-0 rounded-md object-cover outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
        decoding="async"
        loading="lazy"
        src={item.image.url}
      />
    );
  }

  return <IconThumbnail icon={getSearchTypeRenderer(item.itemType).icon} />;
};

const ItemRow = ({
  active,
  context,
  date,
  excerpt: fullExcerpt,
  optionProps,
  pattern,
  thumbnail,
  title,
}: {
  active: boolean;
  context?: null | string;
  date?: Date | string;
  excerpt?: null | string;
  optionProps: React.HTMLAttributes<HTMLDivElement>;
  pattern: null | RegExp;
  thumbnail: React.ReactNode;
  title: string;
}) => {
  const t = useTranslations("core.search");
  const excerpt = searchSnippetAround(
    fullExcerpt ?? "",
    pattern,
    EXCERPT_LENGTH,
  );

  return (
    <div
      className={cn(
        "flex cursor-pointer items-start gap-3 rounded-lg px-2 py-2",
        active && "bg-accent text-accent-foreground",
      )}
      {...optionProps}
    >
      {thumbnail}
      <span className="flex min-h-10 min-w-0 flex-1 flex-col justify-center">
        <span className="flex flex-wrap items-baseline gap-x-2 text-sm">
          <span className="text-foreground max-w-full min-w-0 truncate font-medium">
            <SearchHighlightText pattern={pattern} text={title} />
          </span>
          {context && context !== title && (
            <span className="text-muted-foreground max-w-full min-w-0 truncate text-xs">
              {t("dialog.in_context", { context })}
            </span>
          )}
          {date && (
            <span className="text-muted-foreground ms-auto shrink-0 text-xs">
              <DateFormat date={date} />
            </span>
          )}
        </span>
        {excerpt && (
          <span
            aria-hidden={!active}
            className={cn(
              "grid transition-[grid-template-rows,opacity] duration-150 ease-out motion-reduce:transition-none",
              active
                ? "grid-rows-[1fr] opacity-100"
                : "grid-rows-[0fr] opacity-0",
            )}
          >
            <span className="min-h-0 overflow-hidden">
              <span className="text-muted-foreground line-clamp-2 pt-0.5 text-sm leading-relaxed">
                <SearchHighlightText pattern={pattern} text={excerpt} />
              </span>
            </span>
          </span>
        )}
      </span>
    </div>
  );
};

const ResultGroup = ({
  children,
  label,
}: {
  children: React.ReactNode;
  label: string;
}) => {
  const labelId = React.useId();

  return (
    <div
      aria-labelledby={labelId}
      className="flex flex-col gap-0.5"
      role="group"
    >
      <div
        className="text-muted-foreground px-2 pt-1 pb-1.5 text-xs font-medium"
        id={labelId}
      >
        {label}
      </div>
      {children}
    </div>
  );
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
  const tGlobal = useTranslations("core.global");
  const tTags = useTranslations("core.tags");
  const tSource = useTranslations() as unknown as SearchSourceLabelTranslator;
  const locale = useLocale();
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
  const trimmedTerm = term.trim();
  const isSuggesting = trimmedQuery.length >= SEARCH_SUGGEST_MIN_LENGTH;
  // A fast Enter or tap must never open the previous term's top result.
  const currentTerm = trimmedTerm === trimmedQuery;
  const canSuggest = open && isSuggesting && currentTerm;

  const suggestions = useQuery({
    ...searchSuggestQueryOptions({ locale, term: trimmedTerm }),
    enabled: canSuggest,
  });
  const popular = useQuery({
    ...searchPopularQueryOptions({ locale }),
    enabled: open,
  });
  const sources = getSearchSources();
  const sourceResults = useQueries({
    queries: sources.map(source => ({
      ...searchSourceQueryOptions({ locale, source, term: trimmedTerm }),
      enabled: canSuggest,
    })),
  });

  const active = isSuggesting ? suggestions : popular;
  const currentSuggestions =
    isSuggesting && currentTerm ? suggestions.data : undefined;
  const items: HeaderSearchItem[] = (
    (isSuggesting ? currentSuggestions?.items : popular.data) ?? []
  ).filter(item => isInternalPath(item.url));
  // Tags in use on what this viewer may read; each opens the filtered search.
  const tagEntries = (currentSuggestions?.tags ?? []).map(tag => ({
    id: `tag-${tag.id}`,
    kind: "tag" as const,
    tag,
  }));
  const sourceGroups: SearchSourceGroup[] =
    isSuggesting && currentTerm
      ? sources
          .map((source, index) => ({
            entries: (sourceResults[index]?.data ?? [])
              .filter(item => isInternalPath(item.url))
              .map(item => ({
                id: `source-${source.id}-${item.id}`,
                item,
                kind: "source" as const,
                source,
              })),
            source,
          }))
          .filter(group => group.entries.length > 0)
      : [];
  const leadingGroups = sourceGroups.filter(
    group => group.source.id === firstSourceId,
  );
  const trailingGroups = sourceGroups.filter(
    group => group.source.id !== firstSourceId,
  );
  const sourceEntries = sourceGroups.flatMap(group => group.entries);
  const isSourcePending =
    isSuggesting &&
    sourceResults.some(
      result => !result.data && (result.isFetching || !canSuggest),
    );
  const isLoading = isSuggesting
    ? !currentTerm ||
      (!suggestions.data && (suggestions.isFetching || !canSuggest)) ||
      (items.length === 0 && sourceEntries.length === 0 && isSourcePending)
    : popular.isPending;
  const resultCount = items.length + sourceEntries.length + tagEntries.length;
  const canSeeAll = trimmedQuery.length >= MIN_SEARCH_TERM_LENGTH;
  const pattern = isSuggesting
    ? searchHighlightPattern(searchHighlightWords(trimmedTerm))
    : null;

  const entries: HeaderSearchEntry[] = [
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
  const activePosition = Math.max(0, Math.min(activeIndex, entries.length - 1));
  const activeEntry = isLoading ? undefined : entries[activePosition];

  const completion =
    !isLoading && isSuggesting && query.length > 0
      ? [...items, ...sourceEntries.map(entry => entry.item)].find(item =>
          isSearchCompletion(query, item.title),
        )
      : undefined;
  const ghost = completion ? completion.title.slice(query.length) : "";

  const changeQuery = (value: string) => {
    setQuery(value);
    setActiveIndex(0);
    debounceTerm(value);
  };

  const select = (entry: HeaderSearchEntry) => {
    debounceTerm.cancel();
    if (trimmedQuery) rememberRecentSearch(trimmedQuery);

    if (entry.kind === "see-all") {
      onNavigate(searchPageHref(trimmedQuery));

      return;
    }
    if (entry.kind === "tag") {
      onNavigate(contentTagSearchHref([entry.tag.slug]));

      return;
    }

    if (entry.kind === "item") {
      void recordSearchPopularity({
        itemId: entry.item.itemId,
        itemType: entry.item.itemType,
        signal: "click",
      });
    }
    onNavigate(entry.item.url);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    // Enter and arrows confirm or move an IME candidate while composing.
    if (event.nativeEvent.isComposing) return;
    if (completion && acceptsSearchCompletion(event)) {
      event.preventDefault();
      changeQuery(completion.title);

      return;
    }
    if (isLoading) {
      if (event.key === "Enter" && canSeeAll) {
        event.preventDefault();
        select({ id: "see-all", kind: "see-all" });
      }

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
    position: number,
  ): React.HTMLAttributes<HTMLDivElement> => ({
    "aria-selected": activeEntry?.id === entry.id,
    id: `${listId}-${optionId(entry.id)}`,
    onClick: () => select(entry),
    onMouseMove: () => setActiveIndex(position),
    role: "option",
  });

  const showRecent = !isSuggesting && recent.length > 0;
  const expanded =
    isLoading || entries.length > 0 || isSuggesting || active.isError;
  const positionOf = (entry: HeaderSearchEntry) => entries.indexOf(entry);

  const renderSourceGroup = (group: SearchSourceGroup) => (
    <ResultGroup key={group.source.id} label={tSource(group.source.labelKey)}>
      {group.entries.map(entry => (
        <ItemRow
          active={activeEntry?.id === entry.id}
          context={entry.item.context}
          excerpt={entry.item.excerpt}
          key={entry.id}
          optionProps={optionProps(entry, positionOf(entry))}
          pattern={pattern}
          thumbnail={
            <SourceItemThumbnail
              fallback={group.source.icon}
              item={entry.item}
            />
          }
          title={entry.item.title}
        />
      ))}
    </ResultGroup>
  );

  return (
    <div className="bg-muted text-popover-foreground ring-border flex max-h-[calc(100dvh-2rem)] flex-col overflow-y-auto overscroll-contain rounded-xl p-1 shadow-xl ring-1 sm:max-h-[calc(88dvh-1rem)]">
      <div className="bg-popover ring-border shrink-0 overflow-hidden rounded-lg shadow-xs ring-1">
        <div className="focus-within:ring-ring flex h-14 items-center gap-2 rounded-lg ps-3 pe-1 focus-within:ring-2 focus-within:ring-inset sm:h-16 sm:gap-3 sm:ps-5 sm:pe-3">
          <MagnifyingGlassIcon
            aria-hidden
            className="text-muted-foreground size-5 shrink-0 max-[360px]:hidden sm:size-6"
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
              aria-activedescendant={
                activeEntry
                  ? `${listId}-${optionId(activeEntry.id)}`
                  : undefined
              }
              aria-autocomplete="both"
              aria-controls={listId}
              aria-expanded={expanded}
              aria-label={t("dialog.label")}
              autoComplete="off"
              autoFocus
              className="placeholder:text-muted-foreground relative w-full bg-transparent text-lg outline-none sm:text-xl"
              enterKeyHint="search"
              maxLength={MAX_HEADER_QUERY}
              onChange={event => changeQuery(event.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={tGlobal("search_placeholder")}
              ref={inputRef}
              role="combobox"
              spellCheck={false}
              type="text"
              value={query}
            />
          </div>
          {query && (
            <Button
              aria-label={tGlobal("clear")}
              className="shrink-0 pointer-coarse:size-11"
              onClick={() => {
                changeQuery("");
                inputRef.current?.focus();
              }}
              size="icon-sm"
              type="button"
              variant="ghost"
            >
              <XIcon aria-hidden />
            </Button>
          )}
          {ghost && (
            <span className="text-muted-foreground flex shrink-0 items-center gap-1.5 text-xs max-sm:hidden">
              <Kbd>Tab</Kbd>
              {t("dialog.complete")}
            </span>
          )}
          <DialogClose
            render={
              <Button
                className="shrink-0 pointer-coarse:min-h-11"
                size="sm"
                type="button"
                variant="ghost"
              />
            }
          >
            {tGlobal("close")}
          </DialogClose>
        </div>

        <div aria-live="polite" className="sr-only">
          {isLoading
            ? t("loading")
            : active.isError && resultCount === 0
              ? t("dialog.error")
              : t("dialog.count", { count: resultCount })}
        </div>

        {showRecent && (
          <div className="flex max-h-[24dvh] flex-wrap items-center gap-1.5 overflow-y-auto overscroll-contain border-t px-4 py-3 sm:px-5">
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
                  changeQuery(entry);
                  inputRef.current?.focus();
                }}
                type="button"
              >
                {entry}
              </button>
            ))}
          </div>
        )}

        <AutoHeight open={expanded}>
          <div className="max-h-[min(28rem,60dvh,calc(88dvh-8rem))] overflow-y-auto overscroll-contain border-t p-2">
            {isLoading ? (
              <div aria-hidden className="flex flex-col gap-1 p-1">
                {SKELETON_ROWS.map(id => (
                  <div className="flex items-center gap-3 p-1" key={id}>
                    <Skeleton className="size-10 shrink-0 rounded-md" />
                    <Skeleton className="h-4 w-full rounded-sm" />
                  </div>
                ))}
              </div>
            ) : (
              resultCount === 0 && (
                <p className="text-muted-foreground px-3 py-6 text-center text-sm leading-relaxed text-pretty">
                  {active.isError
                    ? t("dialog.error")
                    : isSuggesting
                      ? t("dialog.no_results")
                      : t("dialog.popular_empty")}
                </p>
              )
            )}
            <div
              aria-busy={isLoading}
              aria-label={t("dialog.label")}
              className="flex flex-col gap-2"
              id={listId}
              role="listbox"
            >
              {!isLoading && leadingGroups.map(renderSourceGroup)}
              {!isLoading && items.length > 0 && (
                <ResultGroup
                  label={
                    isSuggesting ? t("dialog.suggestions") : t("dialog.popular")
                  }
                >
                  {entries.map(
                    entry =>
                      entry.kind === "item" && (
                        <ItemRow
                          active={activeEntry?.id === entry.id}
                          context={entry.item.context}
                          date={entry.item.createdAt}
                          excerpt={entry.item.excerpt}
                          key={entry.id}
                          optionProps={optionProps(entry, positionOf(entry))}
                          pattern={pattern}
                          thumbnail={<ItemThumbnail item={entry.item} />}
                          title={entry.item.title}
                        />
                      ),
                  )}
                </ResultGroup>
              )}
              {!isLoading && tagEntries.length > 0 && (
                <ResultGroup label={tTags("search_group")}>
                  {tagEntries.map(entry => (
                    <ItemRow
                      active={activeEntry?.id === entry.id}
                      context={tTags("search_tag_hint")}
                      key={entry.id}
                      optionProps={optionProps(entry, positionOf(entry))}
                      pattern={pattern}
                      thumbnail={<IconThumbnail icon={HashIcon} />}
                      title={entry.tag.label}
                    />
                  ))}
                </ResultGroup>
              )}
              {!isLoading && trailingGroups.map(renderSourceGroup)}
              {!isLoading &&
                entries.map(
                  entry =>
                    entry.kind === "see-all" && (
                      <div
                        className={cn(
                          "text-foreground flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium wrap-anywhere pointer-coarse:min-h-11",
                          activeEntry?.id === entry.id && "bg-accent",
                        )}
                        key={entry.id}
                        {...optionProps(entry, positionOf(entry))}
                      >
                        <ArrowRightIcon
                          aria-hidden
                          className="size-4 shrink-0"
                        />
                        {t("dialog.see_all", { term: trimmedQuery })}
                      </div>
                    ),
                )}
            </div>
          </div>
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
