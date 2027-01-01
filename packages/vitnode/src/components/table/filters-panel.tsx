import {
  ArrowCounterClockwiseIcon,
  CaretDownIcon,
  CheckIcon,
  SlidersHorizontalIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import type { CascaderOption } from "../ui/cascader-utils";

import { OptionsError } from "../options-error";
import { Button } from "../ui/button";
import { Label } from "../ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
import { Skeleton } from "../ui/skeleton";
import { SlidingNumber } from "../ui/sliding-number";
import {
  type FilterDataTable,
  type FilterOption,
  filterSelectionOf,
  filterTreeOf,
  withFilterSelection,
} from "./filters";
import { useDataTableUrl } from "./navigation";

const ALL = "__all__";

const LazyCascader = React.lazy(async () => ({
  default: (await import("../ui/cascader")).Cascader,
}));

/** How many of `filters` have a value in the URL - for the toggle's badge. */
export const activeFiltersCount = (
  searchParams: URLSearchParams,
  filters: FilterDataTable[],
): number =>
  filters.filter(
    filter =>
      searchParams.has(filter.id) &&
      filterSelectionOf(filter, searchParams).length > 0,
  ).length;

/**
 * The button that opens and closes a {@link FiltersPanelDataTable}, with the
 * number of filters that are on. Pass the panel's `id` as `controls`.
 */
export const FiltersPanelToggle = ({
  controls,
  filters,
  isOpen,
  onOpenChange,
}: {
  controls: string;
  filters: FilterDataTable[];
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  const t = useTranslations("core.global.filters_panel");
  const { searchParams } = useDataTableUrl();
  const count = activeFiltersCount(searchParams, filters);

  return (
    <Button
      aria-controls={controls}
      aria-expanded={isOpen}
      aria-label={count ? t("toggle_active", { count }) : t("toggle")}
      className="shrink-0"
      onClick={() => {
        onOpenChange(!isOpen);
      }}
      variant={isOpen ? "secondary" : "outline"}
    >
      <SlidersHorizontalIcon aria-hidden weight="duotone" />
      {t("toggle")}
      <span aria-hidden className="grid size-5 place-items-center">
        <span
          className={cn(
            "bg-primary text-primary-foreground col-start-1 row-start-1 flex size-5 items-center justify-center rounded-full text-xs tabular-nums transition-opacity duration-150",
            !count && "opacity-0",
          )}
        >
          <SlidingNumber value={count} />
        </span>
        <CaretDownIcon
          aria-hidden
          className={cn(
            "ease-fluid col-start-1 row-start-1 transition-[opacity,rotate] duration-150 motion-reduce:transition-opacity",
            count > 0 && "opacity-0",
            isOpen && "rotate-180",
          )}
        />
      </span>
    </Button>
  );
};

const useFieldOptions = (
  filter: FilterDataTable,
  fieldId: string,
): { options: FilterOption[]; retry?: () => void } => {
  const { onSearch } = filter;
  const remote = useQuery({
    enabled: Boolean(onSearch),
    queryFn: async () => (onSearch ? await onSearch("") : []),
    // Two tables can share a filter id and load different options.
    queryKey: ["vitnode", "data-table", "filter-options", filter.id, fieldId],
    retry: false,
  });

  if (!onSearch) return { options: filter.options ?? [] };

  return {
    options: remote.data ?? [],
    retry:
      remote.isError && !remote.data ? () => void remote.refetch() : undefined,
  };
};

const TreeFilterField = ({
  filter,
  onChange,
  tree,
  value,
}: {
  filter: FilterDataTable;
  onChange: (values: string[]) => void;
  tree: CascaderOption[];
  value: string[];
}) => {
  const t = useTranslations("core.global.filters_panel");
  const id = React.useId();

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id}>{filter.label}</Label>
      <React.Suspense fallback={<Skeleton className="h-10" />}>
        <LazyCascader
          id={id}
          includeChildren
          maxVisibleChips={2}
          multiple
          onValueChange={onChange}
          options={tree}
          placeholder={t("all")}
          searchable
          selectableBranches
          value={value}
        />
      </React.Suspense>
    </div>
  );
};

const FilterField = ({
  filter,
  onChange,
  value,
}: {
  filter: FilterDataTable;
  onChange: (values: string[]) => void;
  value: string[];
}) => {
  const t = useTranslations("core.global.filters_panel");
  const id = React.useId();
  const { options, retry } = useFieldOptions(filter, id);
  const allLabel = filter.single?.allLabel ?? t("all");
  const items = [
    ...(filter.single ? [{ label: allLabel, value: ALL }] : []),
    ...options.map(option => ({ label: option.label, value: option.value })),
  ];
  const list = (
    <SelectContent>
      {items.map(item => (
        <SelectItem key={item.value} value={item.value}>
          {item.label}
        </SelectItem>
      ))}
    </SelectContent>
  );

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id}>{filter.label}</Label>
      {filter.single ? (
        <Select
          items={items}
          onValueChange={next => {
            onChange(typeof next === "string" && next !== ALL ? [next] : []);
          }}
          value={value[0] ?? ALL}
        >
          <SelectTrigger className="w-full" id={id}>
            <SelectValue />
          </SelectTrigger>
          {list}
        </Select>
      ) : (
        <Select
          items={items}
          multiple
          onValueChange={next => {
            onChange(
              Array.isArray(next)
                ? next.filter(
                    (item): item is string => typeof item === "string",
                  )
                : [],
            );
          }}
          value={value}
        >
          <SelectTrigger className="w-full" id={id}>
            <SelectValue placeholder={allLabel} />
          </SelectTrigger>
          {list}
        </Select>
      )}
      {retry ? <OptionsError onRetry={retry} /> : null}
    </div>
  );
};

const draftOf = (searchParams: URLSearchParams, filters: FilterDataTable[]) =>
  Object.fromEntries(
    filters.map(filter => [filter.id, filterSelectionOf(filter, searchParams)]),
  );

/**
 * A data table's filters as an inline panel under the toolbar: one select per
 * filter in a responsive grid, applied together with "Show results" (back to
 * page one) and emptied with "Clear all". It opens and closes with a height
 * transition, kept off under reduced motion. Static `options` are listed as
 * they are; an `onSearch` filter lists what `onSearch("")` returns.
 *
 * `ContentDataTable` renders it for `filtersLayout="panel"`; a custom table
 * renders it under its own toolbar with a {@link FiltersPanelToggle}.
 */
export const FiltersPanelDataTable = ({
  filters,
  id,
  isOpen,
  onApplied,
}: {
  filters: FilterDataTable[];
  /** Matches the toggle's `controls`. */
  id: string;
  isOpen: boolean;
  /** Called after "Show results", e.g. to close the panel. */
  onApplied?: () => void;
}) => {
  const t = useTranslations("core.global.filters_panel");
  const { isPending, navigate, searchParams } = useDataTableUrl();
  const [draft, setDraft] = React.useState(() =>
    draftOf(searchParams, filters),
  );
  const [wasOpen, setWasOpen] = React.useState(isOpen);

  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) setDraft(draftOf(searchParams, filters));
  }

  // The closed panel is inert, which would drop focus to the page.
  const close = () => {
    if (!onApplied) return;

    onApplied();
    document
      .querySelector<HTMLElement>(`[aria-controls="${CSS.escape(id)}"]`)
      ?.focus();
  };

  return (
    <div
      className={cn(
        "@container grid transition-[grid-template-rows,opacity] motion-reduce:transition-opacity",
        isOpen
          ? "ease-fluid grid-rows-[1fr] opacity-100 duration-200"
          : "grid-rows-[0fr] opacity-0 duration-150 ease-in-out",
      )}
      id={id}
      inert={!isOpen}
    >
      <div className="min-h-0 overflow-hidden">
        <form
          aria-label={t("toggle")}
          className="mt-3 flex flex-col gap-4"
          onKeyDown={event => {
            // An open select's list is portaled, so its Escape bubbles here too.
            const isInside = event.currentTarget.contains(event.target as Node);
            if (event.key === "Escape" && isInside) close();
          }}
          onSubmit={event => {
            event.preventDefault();
            let next = searchParams.toString();
            for (const filter of filters) {
              next = withFilterSelection(filter, next, draft[filter.id] ?? []);
            }
            navigate(next);
            close();
          }}
        >
          <div className="grid grid-cols-1 gap-3 @sm:grid-cols-2 @4xl:grid-cols-4">
            {filters.map(filter => {
              const tree = filterTreeOf(filter);
              const field = {
                filter,
                onChange: (values: string[]) => {
                  setDraft(current => ({ ...current, [filter.id]: values }));
                },
                value: draft[filter.id] ?? [],
              };

              return tree ? (
                <TreeFilterField key={filter.id} tree={tree} {...field} />
              ) : (
                <FilterField key={filter.id} {...field} />
              );
            })}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              onClick={() => {
                setDraft(
                  Object.fromEntries(filters.map(filter => [filter.id, []])),
                );
              }}
              type="button"
              variant="ghost"
            >
              <ArrowCounterClockwiseIcon aria-hidden />
              {t("clear_all")}
            </Button>
            <Button isLoading={isPending} type="submit">
              <CheckIcon aria-hidden />
              {t("apply")}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
