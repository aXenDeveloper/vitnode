import { FunnelSimpleIcon, XIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { useAsyncOptions } from "../../hooks/use-async-options";
import { useIsMobile } from "../../hooks/use-mobile";
import { OptionsError } from "../options-error";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import {
  type CascaderOption,
  cascaderSelection,
  cascaderTintStyle,
  findCascaderPath,
} from "../ui/cascader-utils";
import { Checkbox } from "../ui/checkbox";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "../ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";
import { Separator } from "../ui/separator";
import { Skeleton } from "../ui/skeleton";
import { SlidingNumber } from "../ui/sliding-number";
import { Spinner } from "../ui/spinner";
import { TooltipWithContent } from "../ui/tooltip";
import { ValueSwap } from "../ui/value-swap";
import { useDataTableUrl } from "./navigation";
import {
  readTableFilter,
  type TableSearch,
  withTableFilter,
} from "./url-state";

const loadCascader = async () => await import("../ui/cascader");

const LazyCascaderMenu = React.lazy(async () => ({
  default: (await loadCascader()).CascaderMenu,
}));

/** One choice in a faceted filter. */
export interface FilterOption {
  /** Extra words the filter's search box matches, for static `options` only. */
  keywords?: string[];
  /** What the option shows in the filter list. */
  label: React.ReactNode;
  /** Written to the URL; matched by the search box for static `options`. */
  value: string;
}

/**
 * A faceted filter in a data table's toolbar. The selection lives in the URL
 * as `?{id}=a,b`, so the page's query reads it from there; changing it returns
 * the table to the first page.
 */
export interface FilterDataTable {
  /** Selected while the URL has no `{id}` parameter, matching the page's default query. */
  defaultValues?: readonly string[];
  /** The URL parameter the selected values are written to, comma-separated. */
  id: string;
  /** The button's text and the search box's placeholder. */
  label: string;
  /**
   * Loads options from the server instead of `options`: called with `""` when
   * the popover opens, then with the typed text after a 400 ms pause.
   */
  onSearch?: (search: string) => Promise<FilterOption[]>;
  /** A fixed list of choices, searched in the browser. Ignored with `onSearch`. */
  options?: FilterOption[];
  /**
   * Allows one value at a time and adds an "all" entry with this label that
   * clears it. Picking the selected value again also clears it. With
   * `defaultValues`, a cleared filter is `?{id}=all`: the page's query must
   * read that as no filter.
   */
  single?: { allLabel: string };
  /**
   * Choices in a tree instead of `options`, shown as a `Cascader` with
   * checkboxes, each with its `icon` and `color`. A branch's checkbox selects
   * the branch and everything below it.
   * Ignored with `onSearch` and `single`.
   */
  tree?: CascaderOption[];
  /** Extra classes for the filter button in an inline toolbar. */
  triggerClassName?: string;
  /** Decorative icon before the inline filter label. Defaults to a simple funnel. */
  triggerIcon?: React.ReactNode;
}

/** What a cleared `single` filter writes when an absent parameter means its default. */
const EVERY_VALUE = "all";

const clearsToEveryValue = (filter: FilterDataTable): boolean =>
  Boolean(filter.single && filter.defaultValues?.length);

/** The values `filter` has selected in the URL, its defaults included. */
export const filterSelectionOf = (
  filter: FilterDataTable,
  searchParams: URLSearchParams,
): string[] => {
  if (!searchParams.has(filter.id)) return [...(filter.defaultValues ?? [])];
  const values = readTableFilter(searchParams, filter.id);

  return clearsToEveryValue(filter)
    ? values.filter(value => value !== EVERY_VALUE)
    : values;
};

/** The query string with `values` selected for `filter`, back on page one. */
export const withFilterSelection = (
  filter: FilterDataTable,
  search: TableSearch,
  values: string[],
): string =>
  withTableFilter(search, {
    id: filter.id,
    values:
      values.length === 0 && clearsToEveryValue(filter)
        ? [EVERY_VALUE]
        : values,
  });

/** The filter's tree, unless another setting replaces it. */
export const filterTreeOf = (
  filter: FilterDataTable,
): CascaderOption[] | undefined =>
  filter.onSearch || filter.single ? undefined : filter.tree;

/** The selection after toggling `value`; with `single`, at most that one value. */
export const nextFilterSelection = (
  selected: readonly string[],
  value: string,
  single = false,
): string[] => {
  if (single) return selected.includes(value) ? [] : [value];

  return selected.includes(value)
    ? selected.filter(item => item !== value)
    : [...selected, value];
};

/** The selection on the filter's button: up to two labels, or a count. */
function FilterSelectionBadges({
  count,
  options,
}: {
  count: number;
  /** The selected options, or `null` when their labels aren't known. */
  options:
    | (Pick<CascaderOption, "color" | "icon"> &
        Pick<FilterOption, "label" | "value"> & {
          /** From the top option down, for one inside another. */
          path?: string;
        })[]
    | null;
}) {
  const t = useTranslations("core.global");

  return (
    <span className="flex min-w-0 items-center gap-2 ps-2">
      <Separator
        className="data-[orientation=vertical]:h-4"
        orientation="vertical"
      />
      {options === null || options.length > 2 ? (
        <Badge variant="secondary">
          {t.rich("selected_count", {
            count,
            number: () => <SlidingNumber value={count} />,
          })}
        </Badge>
      ) : (
        options.map(({ color, icon, label, path, value }) => {
          const badge = (
            <Badge
              className={cn(
                "min-w-0 shrink",
                !!color && "text-foreground bg-(--cascader-tint)",
                !!icon && "ps-1",
              )}
              key={value}
              style={cascaderTintStyle(color)}
              variant="secondary"
            >
              {icon ? (
                <span
                  aria-hidden
                  className="flex size-4 shrink-0 items-center justify-center overflow-hidden *:max-h-full *:max-w-full *:bg-transparent!"
                >
                  {icon}
                </span>
              ) : null}
              <span className="truncate">{label}</span>
            </Badge>
          );

          return path ? (
            <TooltipWithContent key={value} text={path}>
              {badge}
            </TooltipWithContent>
          ) : (
            badge
          );
        })
      )}
    </span>
  );
}

/**
 * The list can arrive after the popover opened and focused itself. Touch keeps
 * the focus there, so the keyboard doesn't cover the list.
 */
const focusSearchOnArrival = (menu: HTMLDivElement | null) => {
  const popup = menu?.closest("[data-slot=popover-content]");
  if (
    popup &&
    popup === document.activeElement &&
    !window.matchMedia("(pointer: coarse)").matches
  ) {
    menu?.querySelector("input")?.focus();
  }
};

function TreeFilterMenu({
  onChange,
  tree,
  value,
}: {
  onChange: (values: string[]) => void;
  tree: CascaderOption[];
  value: string[];
}) {
  const t = useTranslations("core.global");

  return (
    <>
      <React.Suspense
        fallback={
          <div className="flex flex-col gap-2 p-2">
            <Skeleton className="h-9" />
            <Skeleton className="h-9" />
            <Skeleton className="h-9" />
          </div>
        }
      >
        <div ref={focusSearchOnArrival}>
          <LazyCascaderMenu
            includeChildren
            multiple
            onValueChange={onChange}
            options={tree}
            searchable
            selectableBranches
            value={value}
          />
        </div>
      </React.Suspense>
      <div className="border-t p-1">
        <Button
          className="w-full"
          disabled={value.length === 0}
          onClick={() => onChange([])}
          size="sm"
          variant="ghost"
        >
          <XIcon aria-hidden /> {t("clear_filters")}
        </Button>
      </div>
    </>
  );
}

function FilterItem({ filter }: { filter: FilterDataTable }) {
  const t = useTranslations("core.global");
  const { isPending, navigate, searchParams } = useDataTableUrl();

  const isMobile = useIsMobile();
  const isAsync = Boolean(filter.onSearch);
  const picker = useAsyncOptions(filter.onSearch);

  const selected = filterSelectionOf(filter, searchParams);
  const selectedSet = new Set(selected);
  const options = isAsync ? picker.options : (filter.options ?? []);
  const tree = filterTreeOf(filter);

  const handleOpenChange = (open: boolean) => {
    if (open && isAsync) picker.open();
  };

  const applySelection = (values: string[]) => {
    navigate(withFilterSelection(filter, searchParams, values));
  };

  const toggle = (value: string) => {
    applySelection(
      nextFilterSelection(selected, value, Boolean(filter.single)),
    );
  };

  const selectedStaticOptions = isAsync
    ? null
    : tree
      ? cascaderSelection(tree, selectedSet).map(option => {
          const path = findCascaderPath(tree, option.value);

          return {
            ...option,
            path:
              path.length > 1
                ? path.map(({ label }) => label).join(" › ")
                : undefined,
          };
        })
      : options.filter(option => selectedSet.has(option.value));

  return (
    <Popover onOpenChange={handleOpenChange}>
      <PopoverTrigger
        render={
          <Button
            aria-busy={isPending}
            className={cn("max-w-full", filter.triggerClassName)}
            onFocus={tree ? () => void loadCascader() : undefined}
            onPointerEnter={tree ? () => void loadCascader() : undefined}
            variant="outline"
          />
        }
      >
        {filter.triggerIcon ?? <FunnelSimpleIcon aria-hidden />}
        {filter.label}
        <ValueSwap className="-ms-1.5 min-w-0" swapKey={selected.join(",")}>
          {selected.length > 0 && (
            <FilterSelectionBadges
              count={selected.length}
              options={selectedStaticOptions}
            />
          )}
        </ValueSwap>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className={cn(
          "max-w-[min(--spacing(96),var(--available-width))] p-0",
          tree ? "w-80 gap-0 overflow-x-hidden" : "w-max min-w-56",
        )}
        // Flipping lines the menu up with the button's far edge, which moves
        // under the finger as the selection widens the button.
        collisionAvoidance={isMobile ? { align: "shift" } : undefined}
      >
        {tree ? (
          <TreeFilterMenu
            onChange={applySelection}
            tree={tree}
            value={selected}
          />
        ) : (
          <Command shouldFilter={!isAsync}>
            <CommandInput
              onValueChange={isAsync ? picker.search : undefined}
              placeholder={filter.label}
            />
            <CommandList>
              {picker.isSearching && options.length === 0 ? (
                <div className="flex items-center justify-center py-6">
                  <Spinner />
                </div>
              ) : (
                <>
                  {picker.hasFailed ? (
                    <OptionsError onRetry={picker.retry} />
                  ) : (
                    <CommandEmpty>{t("results_not_found")}</CommandEmpty>
                  )}
                  <CommandGroup>
                    {filter.single ? (
                      <CommandItem
                        data-checked={selected.length === 0}
                        onSelect={() => applySelection([])}
                        value={filter.single.allLabel}
                      >
                        <span>{filter.single.allLabel}</span>
                      </CommandItem>
                    ) : null}
                    {options.map(option => {
                      const isSelected = selectedSet.has(option.value);

                      return (
                        <CommandItem
                          data-checked={filter.single ? isSelected : undefined}
                          key={option.value}
                          keywords={option.keywords}
                          onSelect={() => toggle(option.value)}
                          value={option.value}
                        >
                          {filter.single ? null : (
                            <Checkbox
                              aria-hidden
                              checked={isSelected}
                              className="pointer-events-none"
                              readOnly
                              tabIndex={-1}
                            />
                          )}
                          <span>{option.label}</span>
                        </CommandItem>
                      );
                    })}
                  </CommandGroup>
                </>
              )}
              {selected.length > 0 && !filter.single && (
                <>
                  <CommandSeparator />
                  <CommandGroup>
                    <CommandItem
                      className="justify-center text-center"
                      onSelect={() => applySelection([])}
                    >
                      <XIcon aria-hidden /> {t("clear_filters")}
                    </CommandItem>
                  </CommandGroup>
                </>
              )}
            </CommandList>
          </Command>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** One filter button per entry; `ContentDataTable` renders it from its `filters` prop. */
export function FiltersDataTable({ filters }: { filters: FilterDataTable[] }) {
  return (
    <>
      {filters.map(filter => (
        <FilterItem filter={filter} key={filter.id} />
      ))}
    </>
  );
}
