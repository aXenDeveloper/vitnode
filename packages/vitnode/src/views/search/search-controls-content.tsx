import {
  MagnifyingGlassIcon,
  SlidersHorizontalIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
} from "@tanstack/react-query";
import React from "react";
import { useDebouncedCallback } from "use-debounce";
import { useLocale, useTranslations } from "use-intl";

import { lazyDrawer } from "@/components/lazy-drawer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardPanel } from "@/components/ui/card";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Kbd } from "@/components/ui/kbd";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { useIdlePrepare } from "@/hooks/use-idle-prepare";

import type { SearchFeedVariant } from "./search-feed-content";
import type {
  SearchFeedParams,
  SearchFeedQueryOptions,
} from "./search-feed-query";
import type { SearchFilterValue } from "./search-filters";
import type { SearchSort } from "./search-params";

import { SearchFeedList } from "./search-feed-content";
import { FilterLinkButton } from "./search-filter-parts";
import {
  activeSearchFilterCount,
  EMPTY_SEARCH_FILTERS,
  SearchFilters,
} from "./search-filters";
import { searchFacetsQueryOptions } from "./search-filters-query";
import {
  appliedSearchTerm,
  BROWSE_SEARCH_SORT,
  defaultSearchSort,
  parseSearchTypes,
  SEARCH_SORT_VALUES,
  SEARCH_TERM_DEBOUNCE_MS,
  searchDatePresetStart,
  searchDayRangeBounds,
  searchFeedParamsFor,
  sortForAppliedTerm,
  TERM_SEARCH_SORT,
} from "./search-params";
import {
  SearchActiveTags,
  SearchMissingTags,
  SearchTagGroup,
} from "./search-tag-filter";

export type SearchFeedQueryFactory = (
  params: SearchFeedParams,
) => SearchFeedQueryOptions;

const { Drawer: FiltersDrawer, prepare: prepareFilters } = lazyDrawer(
  async () => (await import("./search-filters-drawer")).SearchFiltersDrawer,
);

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) ||
    target.isContentEditable);

const dateBoundsOf = (
  filters: SearchFilterValue,
  anchor: Date,
): { from?: string; to?: string } => {
  if (filters.range === "all") return {};
  if (filters.range === "custom") {
    return filters.customRange ? searchDayRangeBounds(filters.customRange) : {};
  }

  return { from: searchDatePresetStart(filters.range, anchor).toISOString() };
};

const SearchField = ({
  onChange,
  value,
}: {
  onChange: (value: string) => void;
  value: string;
}) => {
  const t = useTranslations("core.search");
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey)
        return;
      if (isTyping(event.target)) return;
      event.preventDefault();
      inputRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);

    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <InputGroup className="h-11">
      <InputGroupAddon className="ps-3">
        <MagnifyingGlassIcon aria-hidden className="size-5" weight="duotone" />
      </InputGroupAddon>
      <InputGroupInput
        aria-label={t("placeholder")}
        autoComplete="off"
        className="text-ellipsis"
        enterKeyHint="search"
        onChange={event => onChange(event.target.value)}
        placeholder={t("searchField")}
        ref={inputRef}
        type="search"
        value={value}
      />
      <InputGroupAddon align="inline-end" className="pe-3">
        {value ? (
          <button
            aria-label={t("clearSearch")}
            className="hover:bg-muted focus-visible:ring-ring flex size-8 items-center justify-center rounded-full transition-colors focus-visible:ring-2 focus-visible:outline-none pointer-coarse:size-11 [&_svg_path[opacity]]:hidden"
            onClick={() => {
              onChange("");
              inputRef.current?.focus();
            }}
            type="button"
          >
            <XIcon aria-hidden className="size-4" />
          </button>
        ) : (
          <Kbd className="max-sm:hidden">/</Kbd>
        )}
      </InputGroupAddon>
    </InputGroup>
  );
};

const NO_TAGS: readonly string[] = [];

export const SearchControlsContent = ({
  defaultParams,
  feedQuery,
  onSearchChange,
  onTagsChange,
  tags = NO_TAGS,
  variant = "timeline",
}: {
  defaultParams: SearchFeedParams;
  feedQuery: SearchFeedQueryFactory;
  onSearchChange?: (term: string) => void;
  /**
   * Turns tag filtering on: the selected tag slugs live with the caller (the
   * URL), and every change - add, remove, clear all - comes back through
   * here. `replace` asks for no new history entry.
   */
  onTagsChange?: (slugs: string[], options: { replace: boolean }) => void;
  /** The selected tag slugs; every one is required. */
  tags?: readonly string[];
  variant?: SearchFeedVariant;
}) => {
  const t = useTranslations("core.search");
  const locale = useLocale();
  const global = useTranslations("core.global");
  const [open, setOpen] = React.useState<boolean | null>(null);
  useIdlePrepare(prepareFilters);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const id = React.useId();
  const [term, setTerm] = React.useState(defaultParams.search ?? "");
  const [appliedTerm, setAppliedTerm] = React.useState(
    defaultParams.search ?? "",
  );
  const [filters, setFilters] = React.useState<SearchFilterValue>(() => ({
    ...EMPTY_SEARCH_FILTERS,
    types: parseSearchTypes(defaultParams.types),
  }));
  const [rangeAnchor, setRangeAnchor] = React.useState(() => new Date());
  const [sort, setSort] = React.useState<SearchSort>(
    () => defaultParams.sort ?? defaultSearchSort(defaultParams.search),
  );

  const applyTerm = useDebouncedCallback((value: string) => {
    const next = appliedSearchTerm(value);

    if (next === null) return;

    setAppliedTerm(next);
    onSearchChange?.(next);
    setSort(current => {
      if (next.length > 0) return sortForAppliedTerm(current);

      // Nothing to rank by without a term.
      return current === TERM_SEARCH_SORT ? BROWSE_SEARCH_SORT : current;
    });
  }, SEARCH_TERM_DEBOUNCE_MS);

  const changeFilters = (next: SearchFilterValue) => {
    if (next.range !== filters.range) setRangeAnchor(new Date());
    setFilters(next);
  };

  const params = searchFeedParamsFor({
    authorIds: filters.authors.map(author => author.id),
    search: appliedTerm,
    sort,
    tags,
    types: filters.types,
    ...dateBoundsOf(filters, rangeAnchor),
  });
  // A new term, sort or filter keeps the current results on screen until the
  // next ones arrive, instead of collapsing the feed to skeletons.
  const query = useInfiniteQuery({
    ...feedQuery(params),
    placeholderData: keepPreviousData,
  });
  const facets = useQuery(searchFacetsQueryOptions({ locale, params }));
  const firstPage = query.data?.pages[0];
  const total = firstPage?.pageInfo.totalCount;
  const resolvedTags = firstPage?.tags;
  const missingTags = firstPage?.missingTags ?? [];
  const missingTagSet = new Set(missingTags);
  const tagsEnabled = onTagsChange !== undefined;
  const active =
    activeSearchFilterCount(filters) + (tagsEnabled ? tags.length : 0);

  const setTags = (slugs: string[]) =>
    onTagsChange?.(slugs, { replace: false });
  const clearAll = () => {
    setFilters(EMPTY_SEARCH_FILTERS);
    if (tags.length > 0) setTags([]);
  };

  const reset = active > 0 && (
    <>
      <Badge
        aria-label={t("filters.active", { count: active })}
        role="status"
        count={active}
        variant="info"
      />
      <span className="ms-auto">
        <FilterLinkButton onClick={clearAll}>
          {t("filters.clearAll")}
        </FilterLinkButton>
      </span>
    </>
  );
  const sidebar = (
    <SearchFilters
      onChange={changeFilters}
      tagFilter={
        tagsEnabled && (
          <SearchTagGroup
            onChange={setTags}
            resolved={resolvedTags}
            value={tags}
          />
        )
      }
      typeCounts={facets.data?.types}
      value={filters}
    />
  );

  return (
    <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[17rem_minmax(0,1fr)]">
      <aside
        aria-label={t("filters.title")}
        className="sticky top-20 hidden min-w-0 lg:block"
      >
        <Card className="max-h-[calc(100dvh-6rem)]">
          <div className="flex min-h-10 items-center gap-2 px-3">
            <SlidersHorizontalIcon
              aria-hidden
              className="text-primary size-4"
              weight="duotone"
            />
            <h2 className="text-sm font-semibold">{t("filters.title")}</h2>
            {reset}
          </div>
          <CardPanel className="min-h-0 flex-auto overflow-y-auto">
            {sidebar}
          </CardPanel>
        </Card>
      </aside>

      <div
        aria-busy={query.isFetching && !query.isFetchingNextPage}
        className="flex min-w-0 flex-col gap-3"
      >
        <div className="flex items-center gap-2">
          <SearchField
            onChange={value => {
              setTerm(value);
              applyTerm(value);
            }}
            value={term}
          />
          <Button
            aria-controls={open ? id : undefined}
            aria-expanded={!!open}
            aria-haspopup="dialog"
            onClick={() => setOpen(true)}
            onFocus={prepareFilters}
            onPointerDown={prepareFilters}
            ref={triggerRef}
            aria-label={
              active
                ? global("filters_panel.toggle_active", { count: active })
                : t("filters.title")
            }
            className="h-11 min-w-11 px-3 lg:hidden"
            variant="outline"
          >
            <SlidersHorizontalIcon aria-hidden weight="duotone" />
            <span className="max-sm:hidden">{t("filters.title")}</span>
            {active > 0 && <Badge count={active} variant="info" />}
          </Button>
          {open !== null && (
            <FiltersDrawer
              id={id}
              onOpenChange={setOpen}
              open={open}
              reset={reset}
              triggerRef={triggerRef}
            >
              {sidebar}
            </FiltersDrawer>
          )}
        </div>

        <div className="flex items-center gap-3">
          <p aria-live="polite" className="text-muted-foreground text-sm">
            {total === undefined
              ? query.isError
                ? null
                : t("loading")
              : t("results", { count: total })}
          </p>
          <NativeSelect
            aria-label={t("sortBy")}
            className="ms-auto w-32"
            onChange={event => setSort(event.target.value as SearchSort)}
            size="sm"
            value={sort}
          >
            {SEARCH_SORT_VALUES.map(value => (
              <NativeSelectOption key={value} value={value}>
                {t(`sort.${value}`)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>

        {tagsEnabled && (
          <>
            <SearchActiveTags
              onClearAll={clearAll}
              onRemove={slug => setTags(tags.filter(entry => entry !== slug))}
              resolved={resolvedTags}
              value={tags}
            />
            <SearchMissingTags
              missing={missingTags}
              onRemove={() =>
                setTags(tags.filter(slug => !missingTagSet.has(slug)))
              }
            />
          </>
        )}

        <SearchFeedList
          chronological={sort !== "relevance"}
          highlight={appliedTerm}
          query={query}
          variant={variant}
        />
      </div>
    </div>
  );
};
