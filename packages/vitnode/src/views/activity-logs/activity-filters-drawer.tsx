import type { AuditStaffLog } from "@vitnode/api/lib/audit/const";

import {
  CheckIcon,
  FunnelXIcon,
  SlidersHorizontalIcon,
} from "@phosphor-icons/react/ssr";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import React from "react";
import { useDebouncedCallback } from "use-debounce";
import { useTranslations } from "use-intl";

import type { FilterDataTable, FilterOption } from "@/components/table/filters";

import { OptionsError } from "@/components/options-error";
import { useDataTableUrl } from "@/components/table/navigation";
import { readTableFilter, withTableFilter } from "@/components/table/url-state";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";

import { ACTIVITY_QUERY_ROOT } from "./activity-query";

const COLLAPSED_OPTIONS = 8;

export const OptionChip = ({
  children,
  isSelected,
  onSelect,
}: {
  children: React.ReactNode;
  isSelected: boolean;
  onSelect: () => void;
}) => (
  <button
    aria-pressed={isSelected}
    className={cn(
      "focus-visible:ring-ring/50 flex min-h-10 items-center gap-1.5 rounded-full border px-4 text-sm font-medium outline-none select-none focus-visible:ring-3",
      "transition-[background-color,border-color,color,scale] duration-150 ease-out motion-safe:active:scale-97 motion-reduce:transition-none",
      isSelected
        ? "border-primary bg-primary text-primary-foreground"
        : "bg-card text-foreground border-foreground/15 hover:bg-muted",
    )}
    onClick={onSelect}
    type="button"
  >
    {isSelected ? <CheckIcon aria-hidden className="size-4" /> : null}
    {children}
  </button>
);

const useFilterSelection = (filter: FilterDataTable) => {
  const { navigate, searchParams } = useDataTableUrl();
  const selected = readTableFilter(searchParams, filter.id);
  const select = (values: string[]) => {
    navigate(withTableFilter(searchParams, { id: filter.id, values }));
  };
  const toggle = (value: string) => {
    if (filter.single) {
      select(selected.includes(value) ? [] : [value]);
    } else {
      select(
        selected.includes(value)
          ? selected.filter(item => item !== value)
          : [...selected, value],
      );
    }
  };

  return { select, selected: new Set(selected), toggle };
};

const FilterChips = ({
  children,
  filter,
  options,
  selection: { select, selected, toggle },
}: {
  /** After the chips: "Show all", an error or "No options". */
  children: React.ReactNode;
  filter: FilterDataTable;
  options: FilterOption[];
  selection: ReturnType<typeof useFilterSelection>;
}) => (
  <div className="flex flex-wrap gap-2">
    {filter.single ? (
      <OptionChip
        isSelected={selected.size === 0}
        onSelect={() => {
          select([]);
        }}
      >
        {filter.single.allLabel}
      </OptionChip>
    ) : null}
    {options.map(option => (
      <OptionChip
        isSelected={selected.has(option.value)}
        key={option.value}
        onSelect={() => {
          toggle(option.value);
        }}
      >
        {option.label}
      </OptionChip>
    ))}
    {children}
  </div>
);

const NoOptions = () => {
  const t = useTranslations("core.activity_logs.filters");

  return (
    <p className="text-muted-foreground py-2 text-sm">{t("no_options")}</p>
  );
};

/** Options the server finds as the member types. */
const AsyncFilterOptions = ({
  filter,
  onSearch,
  staff,
}: {
  filter: FilterDataTable;
  onSearch: NonNullable<FilterDataTable["onSearch"]>;
  staff: AuditStaffLog;
}) => {
  const t = useTranslations("core.activity_logs.filters");
  const selection = useFilterSelection(filter);
  const [term, setTerm] = React.useState("");
  const setTermLater = useDebouncedCallback(setTerm, 400);
  const query = useQuery({
    placeholderData: keepPreviousData,
    queryFn: async () => await onSearch(term),
    queryKey: [
      ...ACTIVITY_QUERY_ROOT,
      "filter-options",
      staff,
      filter.id,
      term,
    ],
    retry: false,
  });
  const options = query.data ?? [];

  return (
    <>
      <div className="relative">
        <Input
          aria-label={filter.label}
          className="h-10 pe-9"
          enterKeyHint="search"
          onChange={event => {
            setTermLater(event.target.value);
          }}
          placeholder={t("search_in", { filter: filter.label })}
          type="search"
        />
        {query.isFetching ? (
          <Spinner className="absolute end-3 top-1/2 -translate-y-1/2" />
        ) : null}
      </div>
      <FilterChips filter={filter} options={options} selection={selection}>
        {query.isError ? (
          <OptionsError onRetry={() => void query.refetch()} />
        ) : options.length === 0 && !query.isFetching ? (
          <NoOptions />
        ) : null}
      </FilterChips>
    </>
  );
};

const matchesTerm = (option: FilterOption, term: string) =>
  [
    typeof option.label === "string" ? option.label : "",
    ...(option.keywords ?? []),
  ].some(text => text.toLowerCase().includes(term.toLowerCase()));

/** A fixed list, cut to its first options until it's searched or expanded. */
const StaticFilterOptions = ({ filter }: { filter: FilterDataTable }) => {
  const t = useTranslations("core.activity_logs.filters");
  const selection = useFilterSelection(filter);
  const [term, setTerm] = React.useState("");
  const [isExpanded, setIsExpanded] = React.useState(false);
  const all = filter.options ?? [];
  const isLong = all.length > COLLAPSED_OPTIONS;
  const isCollapsed = isLong && !isExpanded && !term;
  const matching = term ? all.filter(option => matchesTerm(option, term)) : all;
  const options = isCollapsed
    ? matching.filter(
        (option, index) =>
          index < COLLAPSED_OPTIONS || selection.selected.has(option.value),
      )
    : matching;

  return (
    <>
      {isLong ? (
        <Input
          aria-label={filter.label}
          className="h-10"
          enterKeyHint="search"
          onChange={event => {
            setTerm(event.target.value.trim());
          }}
          placeholder={t("search_in", { filter: filter.label })}
          type="search"
        />
      ) : null}
      <FilterChips filter={filter} options={options} selection={selection}>
        {isCollapsed ? (
          <button
            className="text-primary focus-visible:ring-ring/50 min-h-10 rounded-full px-3 text-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-3"
            onClick={() => {
              setIsExpanded(true);
            }}
            type="button"
          >
            {t("show_all", { count: all.length })}
          </button>
        ) : null}
        {options.length === 0 && term ? <NoOptions /> : null}
      </FilterChips>
    </>
  );
};

const FilterSection = ({
  filter,
  staff,
}: {
  filter: FilterDataTable;
  staff: AuditStaffLog;
}) => {
  const headingId = React.useId();

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h3 className="text-sm font-medium" id={headingId}>
        {filter.label}
      </h3>
      {filter.onSearch ? (
        <AsyncFilterOptions
          filter={filter}
          onSearch={filter.onSearch}
          staff={staff}
        />
      ) : (
        <StaticFilterOptions filter={filter} />
      )}
    </section>
  );
};

/**
 * The toolbar filters of a data table in a bottom drawer, for a phone: one
 * button beside the search that says how many filters are on, and a drawer
 * with every filter's options as chips. A tap applies right away, like the
 * filter popovers on a wider screen; "Show results" closes the drawer.
 */
export const ActivityFiltersDrawer = ({
  extra,
  filters,
  resultCount,
  staff,
}: {
  /**
   * A filter that is not a faceted one, such as the date range: its section
   * (shown first) and the URL keys it writes, for the active count and "Clear all".
   */
  extra?: { keys: string[]; section: React.ReactNode };
  filters: FilterDataTable[];
  /** Entries matching the current filters, for the close button; absent while loading. */
  resultCount?: number;
  /** Which staff log the filters' own options come from. */
  staff: AuditStaffLog;
}) => {
  const t = useTranslations("core.activity_logs.filters");
  const { navigate, searchParams } = useDataTableUrl();
  const [isOpen, setIsOpen] = React.useState(false);
  const isExtraActive = (extra?.keys ?? []).some(key => searchParams.has(key));
  const activeCount =
    filters.filter(
      filter => readTableFilter(searchParams, filter.id).length > 0,
    ).length + (isExtraActive ? 1 : 0);

  const clearAll = () => {
    let next: string = searchParams.toString();
    for (const filter of filters) {
      next = withTableFilter(next, { id: filter.id, values: [] });
    }
    for (const key of extra?.keys ?? []) {
      next = withTableFilter(next, { id: key, values: [] });
    }
    navigate(next);
  };

  return (
    <Drawer onOpenChange={setIsOpen} open={isOpen}>
      <DrawerTrigger
        render={
          <Button
            aria-label={
              activeCount ? t("open_active", { count: activeCount }) : t("open")
            }
            className="shrink-0"
            variant="outline"
          />
        }
      >
        <SlidersHorizontalIcon aria-hidden weight="duotone" />
        {t("open")}
        {activeCount ? (
          <span
            aria-hidden
            className="bg-primary text-primary-foreground flex size-5 items-center justify-center rounded-full text-xs tabular-nums"
          >
            {activeCount}
          </span>
        ) : null}
      </DrawerTrigger>
      <DrawerContent>
        <DrawerHeader className="flex-row items-center justify-between gap-2 border-b pb-3 text-start">
          <DrawerTitle className="text-base font-semibold">
            {t("open")}
          </DrawerTitle>
          {activeCount ? (
            <Button onClick={clearAll} size="sm" variant="ghost">
              <FunnelXIcon aria-hidden weight="duotone" />
              {t("clear_all")}
            </Button>
          ) : null}
        </DrawerHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain px-4 py-5">
          {extra?.section}
          {filters.map(filter => (
            <FilterSection filter={filter} key={filter.id} staff={staff} />
          ))}
        </div>
        <DrawerFooter className="border-t pb-[max(env(safe-area-inset-bottom),1rem)]">
          <DrawerClose render={<Button className="h-11 w-full" />}>
            <CheckIcon aria-hidden />
            {resultCount === undefined
              ? t("show_results")
              : t("show_count", { count: resultCount })}
          </DrawerClose>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
};
