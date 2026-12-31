import { FunnelSimpleIcon, XIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { useAsyncOptions } from "../../hooks/use-async-options";
import { OptionsError } from "../options-error";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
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
import { SlidingNumber } from "../ui/sliding-number";
import { Spinner } from "../ui/spinner";
import { ValueSwap } from "../ui/value-swap";
import { useDataTableUrl } from "./navigation";
import {
  readTableFilter,
  type TableSearch,
  withTableFilter,
} from "./url-state";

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
  options: FilterOption[] | null;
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
        options.map(option => (
          <Badge
            className="min-w-0 shrink"
            key={option.value}
            variant="secondary"
          >
            <span className="truncate">{option.label}</span>
          </Badge>
        ))
      )}
    </span>
  );
}

export function FilterPickerDataTable({
  filter,
  isPending,
  onChange: applySelection,
  value: selected,
}: {
  filter: FilterDataTable;
  isPending?: boolean;
  onChange: (values: string[]) => void;
  value: string[];
}) {
  const t = useTranslations("core.global");

  const isAsync = Boolean(filter.onSearch);
  const picker = useAsyncOptions(filter.onSearch);

  const selectedSet = new Set(selected);
  const options = isAsync ? picker.options : (filter.options ?? []);

  const handleOpenChange = (open: boolean) => {
    if (open && isAsync) picker.open();
  };

  const toggle = (value: string) => {
    applySelection(
      nextFilterSelection(selected, value, Boolean(filter.single)),
    );
  };

  const selectedStaticOptions = isAsync
    ? null
    : (filter.options ?? []).filter(option => selectedSet.has(option.value));

  return (
    <Popover onOpenChange={handleOpenChange}>
      <PopoverTrigger
        render={
          <Button
            aria-busy={isPending}
            type="button"
            className={cn("max-w-full", filter.triggerClassName)}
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
        className="w-max max-w-[min(--spacing(96),var(--available-width))] min-w-56 p-0"
      >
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
      </PopoverContent>
    </Popover>
  );
}

/** One filter button per entry; `ContentDataTable` renders it from its `filters` prop. */
export function FiltersDataTable({ filters }: { filters: FilterDataTable[] }) {
  const { isPending, navigate, searchParams } = useDataTableUrl();
  return (
    <>
      {filters.map(filter => (
        <FilterPickerDataTable
          filter={filter}
          isPending={isPending}
          key={filter.id}
          onChange={values => {
            navigate(withFilterSelection(filter, searchParams, values));
          }}
          value={filterSelectionOf(filter, searchParams)}
        />
      ))}
    </>
  );
}
