import {
  CalendarIcon,
  CaretDownIcon,
  CheckIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { useFormatter, useNow, useTranslations } from "use-intl";

import { Avatar } from "@/components/avatar";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Checkbox } from "@/components/ui/checkbox";
import { fieldControlClassName } from "@/components/ui/field-styles";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { SlidingNumber } from "@/components/ui/sliding-number";
import { isCoarsePointer } from "@/lib/coarse-pointer";

import type { SearchDateRange, SearchDayRange } from "./search-params";
import type { SearchResultAuthor } from "./types";

import { getSearchTypeRenderer, searchTypeKeys } from "./registry";
import { AuthorOptions } from "./search-author-options";
import {
  filterFieldClassName,
  FilterGroup,
  FilterPicker,
} from "./search-filter-parts";
import { SEARCH_DATE_PRESETS } from "./search-params";

export interface SearchFilterValue {
  authors: SearchResultAuthor[];
  customRange: null | SearchDayRange;
  range: SearchDateRange;
  types: string[];
}

export const EMPTY_SEARCH_FILTERS: SearchFilterValue = {
  authors: [],
  customRange: null,
  range: "all",
  types: [],
};

export const activeSearchFilterCount = ({
  authors,
  range,
  types,
}: SearchFilterValue): number =>
  types.length + authors.length + (range === "all" ? 0 : 1);

const ROW =
  "ease-fluid hover:bg-muted/70 flex min-h-8 pointer-coarse:min-h-11 cursor-pointer items-center gap-2.5 rounded-md px-2 py-1 text-sm wrap-anywhere transition-colors duration-150 motion-reduce:transition-none";

const middayOf = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);

const TypeGroup = ({
  counts,
  onChange,
  types,
}: {
  counts?: null | Record<string, number>;
  onChange: (types: string[]) => void;
  types: string[];
}) => {
  const t = useTranslations("core.search");

  return (
    <FilterGroup
      label={t("filters.content")}
      onReset={types.length > 0 ? () => onChange([]) : undefined}
    >
      {searchTypeKeys.map(key => {
        const renderer = getSearchTypeRenderer(key);
        const Icon = renderer.icon;
        const checked = types.includes(key);

        return (
          <label className={ROW} key={key}>
            <Checkbox
              aria-label={t(renderer.labelKey)}
              checked={checked}
              onCheckedChange={() =>
                onChange(
                  checked
                    ? types.filter(type => type !== key)
                    : [...types, key],
                )
              }
            />
            <Icon
              aria-hidden
              className="text-muted-foreground size-4"
              weight="duotone"
            />
            <span className="text-foreground">{t(renderer.labelKey)}</span>
            {counts && (
              <span className="text-muted-foreground ms-auto text-xs tabular-nums">
                <SlidingNumber value={counts[key] ?? 0} />
              </span>
            )}
          </label>
        );
      })}
    </FilterGroup>
  );
};

const useDayRangeLabel = (range: null | SearchDayRange) => {
  const format = useFormatter();

  return range
    ? format.dateTimeRange(range.from, range.to, {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "";
};

const CustomRangeField = ({
  autoOpen,
  onChange,
  range,
}: {
  autoOpen: boolean;
  onChange: (range: SearchDayRange) => void;
  range: SearchDayRange;
}) => {
  const t = useTranslations("core.search.filters");
  const [open, setOpen] = React.useState(autoOpen);
  const label = useDayRangeLabel(range);
  const today = useNow();

  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger
        aria-label={t("customRange", { range: label })}
        render={
          <button
            className={cn(
              fieldControlClassName,
              "hover:bg-muted flex h-9 w-full items-center gap-2 px-2 text-start text-sm pointer-coarse:h-11",
            )}
            type="button"
          />
        }
      >
        <CalendarIcon
          aria-hidden
          className="text-muted-foreground size-4 shrink-0"
          weight="duotone"
        />
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <CaretDownIcon
          aria-hidden
          className="text-muted-foreground size-4 shrink-0"
        />
      </PopoverTrigger>
      <PopoverContent align="start" className="flex w-auto flex-col gap-0 p-0">
        <Calendar
          defaultMonth={range.to}
          disabled={{ after: today }}
          endMonth={today}
          mode="range"
          numberOfMonths={1}
          onSelect={selected => {
            if (!selected?.from) return;
            onChange({
              from: middayOf(selected.from),
              to: middayOf(selected.to ?? selected.from),
            });
          }}
          selected={range}
        />
        <div className="flex items-center justify-between gap-2 border-t p-2">
          <span className="text-muted-foreground px-1 text-xs">
            {t("pickDates")}
          </span>
          <Button onClick={() => setOpen(false)} size="sm">
            <CheckIcon aria-hidden />
            {t("done")}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
};

const defaultCustomRange = (): SearchDayRange => {
  const today = new Date();

  return {
    from: new Date(today.getFullYear(), today.getMonth(), 1, 12),
    to: middayOf(today),
  };
};

const DateGroup = ({
  customRange,
  onChange,
  range,
}: {
  customRange: null | SearchDayRange;
  onChange: (next: Pick<SearchFilterValue, "customRange" | "range">) => void;
  range: SearchDateRange;
}) => {
  const t = useTranslations("core.search");
  const [openCalendar, setOpenCalendar] = React.useState(false);
  const options: SearchDateRange[] = ["all", ...SEARCH_DATE_PRESETS, "custom"];

  return (
    <FilterGroup
      label={t("filters.date")}
      onReset={
        range === "all"
          ? undefined
          : () => onChange({ customRange, range: "all" })
      }
    >
      <RadioGroup
        aria-label={t("filters.date")}
        className="gap-0"
        onValueChange={value => {
          const next = value as SearchDateRange;
          setOpenCalendar(next === "custom");
          onChange({
            customRange:
              next === "custom"
                ? (customRange ?? defaultCustomRange())
                : customRange,
            range: next,
          });
        }}
        value={range}
      >
        {options.map(option => (
          <label className={ROW} key={option}>
            <RadioGroupItem aria-label={t(`range.${option}`)} value={option} />
            <span
              className={cn(
                "text-foreground",
                range === option && "font-medium",
              )}
            >
              {t(`range.${option}`)}
            </span>
          </label>
        ))}
      </RadioGroup>
      {range === "custom" && customRange && (
        <div className="px-2 pt-1">
          <CustomRangeField
            autoOpen={openCalendar}
            onChange={next => onChange({ customRange: next, range: "custom" })}
            range={customRange}
          />
        </div>
      )}
    </FilterGroup>
  );
};

const AuthorGroup = ({
  authors,
  onChange,
}: {
  authors: SearchResultAuthor[];
  onChange: (authors: SearchResultAuthor[]) => void;
}) => {
  const t = useTranslations("core.search.filters");

  const toggle = (author: SearchResultAuthor) =>
    onChange(
      authors.some(entry => entry.id === author.id)
        ? authors.filter(entry => entry.id !== author.id)
        : [...authors, author],
    );

  return (
    <FilterGroup
      label={t("authors")}
      onReset={authors.length > 0 ? () => onChange([]) : undefined}
    >
      <div className="px-2">
        <div className={filterFieldClassName}>
          {authors.map(author => (
            <span
              className="bg-muted text-foreground flex h-7 max-w-full min-w-0 items-center gap-1.5 rounded-full px-0.5 text-sm pointer-coarse:h-11"
              key={author.id}
            >
              <Avatar alt="" size={24} user={author} />
              <span className="min-w-0 truncate">{author.name}</span>
              <button
                aria-label={t("removeAuthor", { name: author.name })}
                className="hover:bg-background focus-visible:ring-ring relative flex size-6 shrink-0 items-center justify-center rounded-full focus-visible:ring-2 focus-visible:outline-none pointer-coarse:size-11 [&_svg_path[opacity]]:hidden"
                onClick={() => toggle(author)}
                type="button"
              >
                <XIcon aria-hidden className="size-3.5" />
              </button>
            </span>
          ))}
          <FilterPicker
            autoFocus={!isCoarsePointer()}
            label={authors.length > 0 ? t("addAuthor") : t("anyAuthor")}
            renderOptions={({ term }) => (
              <AuthorOptions onToggle={toggle} selected={authors} term={term} />
            )}
            searchLabel={t("findAuthor")}
          />
        </div>
      </div>
    </FilterGroup>
  );
};

export const SearchFilters = ({
  onChange,
  tagFilter,
  typeCounts,
  value,
}: {
  onChange: (value: SearchFilterValue) => void;
  tagFilter?: React.ReactNode;
  typeCounts?: null | Record<string, number>;
  value: SearchFilterValue;
}) => (
  <>
    {tagFilter}
    <TypeGroup
      counts={typeCounts}
      onChange={types => onChange({ ...value, types })}
      types={value.types}
    />
    <DateGroup
      customRange={value.customRange}
      onChange={next => onChange({ ...value, ...next })}
      range={value.range}
    />
    <AuthorGroup
      authors={value.authors}
      onChange={authors => onChange({ ...value, authors })}
    />
  </>
);
