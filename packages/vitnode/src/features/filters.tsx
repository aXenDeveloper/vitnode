import type { FeatureTableView } from "@vitnode/api/features/client";

import {
  MagnifyingGlassIcon,
  SortAscendingIcon,
} from "@phosphor-icons/react/ssr";
import { useInfiniteQuery } from "@tanstack/react-query";
import { humanize } from "@vitnode/api/features/columns";
import { isWhen } from "@vitnode/api/features/times";
import React from "react";
import { useTranslations } from "use-intl";

import { parseDateString, toDateString } from "@/components/ui/calendar-utils";
import { DatePicker } from "@/components/ui/date-picker";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

import type { FeatureSite } from "./context";
import type { FeatureTable } from "./types";

import { useFeatureSite, useTableView } from "./context";
import { featureListOptions, useFeatureFilters } from "./data";
import { choiceLabel, isPrivateTable, ratingColumnOf, titleOf } from "./values";

const DAY_FORMAT = { dateStyle: "medium" } as const;
const MAX_FILTERS = 3;
/** A choice with more options than this is a menu, not a row of chips. */
const MAX_CHIPS = 4;
/** No option is called this, and a toggle has to have a value. */
const ANY = "*";

/**
 * The columns a list offers to filter by when the page does not say: the day
 * of an appointment, its choices, then what its rows belong to, such as a match to a team.
 */
export const defaultFilters = (
  tables: Record<string, FeatureTableView>,
  table: string,
): string[] => {
  const columns = Object.entries(tables[table].columns);

  return [
    ...columns.filter(([, { slot }]) => slot !== undefined),
    ...columns.filter(([, { kind }]) => kind === "choice"),
    ...columns.filter(
      ([, { by, kind, table: target }]) =>
        kind === "ref" &&
        by === undefined &&
        target !== undefined &&
        target !== table &&
        !isPrivateTable(tables[target]),
    ),
  ]
    .map(([key]) => key)
    .slice(0, MAX_FILTERS);
};

/**
 * The values of a choice that are worth filtering by: on the main page, not
 * the ones whose rows are all on a page of their own.
 */
export const optionsToFilterBy = (
  { page, pages }: Pick<FeatureSite, "page" | "pages">,
  table: string,
  key: string,
  options: readonly string[],
): readonly string[] => {
  const ofTable = pages.filter(other => other.table === table);
  const current = ofTable.find(({ name }) => name === page);
  // All rows of this page have the same one.
  if (current && key in current.where) return [];
  if (current) return options;

  return options.filter(
    option =>
      !ofTable.some(
        ({ where }) => where[key] === option && Object.keys(where).length === 1,
      ),
  );
};

interface SortLabel {
  key: string;
  values?: Record<string, string>;
}

/** The words for one of a table's `sorts`, as a message of `core.features.sort`. */
export const sortLabelOf = (
  tables: Record<string, FeatureTableView>,
  table: string,
  sort: string,
): SortLabel => {
  const by = sort.replace(/^-/, "");
  const direction = sort.startsWith("-") ? "desc" : "asc";
  if (by === "createdAt") return { key: `created_${direction}` };
  if (!(by in tables[table].columns)) {
    return ratingColumnOf(tables[by]) === undefined
      ? {
          key: `count_${direction}`,
          values: { name: humanize(by).toLowerCase() },
        }
      : { key: `rated_${direction}` };
  }
  const { kind, label } = tables[table].columns[by];
  const type =
    kind === "text"
      ? "text"
      : kind === "date" || kind === "datetime"
        ? "date"
        : kind === "int" || kind === "number" || kind === "rating"
          ? "number"
          : "value";

  return { key: `${type}_${direction}`, values: { label } };
};

/** The orders people can choose, kept in the URL; nothing with only one. */
export const SortMenu = ({ of: table }: { of: FeatureTable }) => {
  const t = useTranslations("core.features.sort");
  const { page, pages, view } = useFeatureSite();
  const { tables } = view;
  const { columns, sorts } = useTableView(table);
  const [filters, setFilter] = useFeatureFilters(table.name);
  // What is upcoming starts with the next one.
  const isByTime = pages.some(
    ({ name, where }) =>
      name === page &&
      Object.entries(where).some(([key, value]) => isWhen(columns[key], value)),
  );
  if (sorts.length < 2 || isByTime) return null;
  const items = sorts.map(sort => {
    const { key, values } = sortLabelOf(tables, table.name, sort);

    return { label: t(key as "created_desc", values as never), value: sort };
  });

  return (
    <Select
      items={items}
      onValueChange={value => {
        setFilter("sort", value === sorts[0] ? null : (value as string));
      }}
      value={sorts.find(sort => sort === filters.sort) ?? sorts[0]}
    >
      <SelectTrigger aria-label={t("label")} className="w-auto">
        <SortAscendingIcon aria-hidden />
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="w-auto min-w-(--anchor-width)">
        {items.map(({ label, value }) => (
          <SelectItem key={value} value={value}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};

interface FilterItem {
  label: string;
  value: string;
}

/** A menu with every value of one column, and the one for all rows. */
const FilterMenu = ({
  isPending,
  label,
  onChange,
  value,
  values,
}: {
  isPending?: boolean;
  label: string;
  onChange: (value: string) => void;
  value: string;
  values: readonly FilterItem[];
}) => {
  const t = useTranslations("core.features");
  const items = [{ label: t("any", { label }), value: ANY }, ...values];

  return (
    <Select
      disabled={isPending}
      items={items}
      onValueChange={next => onChange(next as string)}
      value={value}
    >
      <SelectTrigger
        aria-label={label}
        className="min-w-36 flex-1 sm:flex-none"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map(item => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};

/** Most rows a menu lists to filter by; more is for the search box. */
const MAX_OPTIONS = "100";

/** Filters by what the rows belong to, chosen by its title. */
const ReferenceFilter = ({
  label,
  onChange,
  target,
  value,
}: {
  label: string;
  onChange: (value: string) => void;
  target: string;
  value: string;
}) => {
  const { view } = useFeatureSite();
  const { data, isPending } = useInfiniteQuery(
    featureListOptions(view.name, target, { limit: MAX_OPTIONS }),
  );
  const rows = data?.pages[0]?.rows ?? [];
  if (!isPending && rows.length < 2 && value === ANY) return null;

  return (
    <FilterMenu
      isPending={isPending}
      label={label}
      onChange={onChange}
      value={value}
      values={rows.map(row => ({
        label: titleOf(view, target, row),
        value: String(row.id),
      }))}
    />
  );
};

/** What is upcoming, what is past, or one day. */
const TimeFilter = ({
  label,
  onChange,
  value,
}: {
  label: string;
  onChange: (value: string) => void;
  value: string;
}) => {
  const t = useTranslations("core.features.time");

  return (
    <>
      <ToggleGroup
        aria-label={label}
        onValueChange={([next]) => onChange(next ?? ANY)}
        size="sm"
        spacing={1}
        value={[value]}
        variant="outline"
      >
        {(["upcoming", "past"] as const).map(when => (
          <ToggleGroupItem
            className="rounded-full px-3"
            key={when}
            value={when}
          >
            {t(when)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <div className="min-w-36 flex-1 sm:w-44 sm:flex-none">
        <DatePicker
          allowClear
          aria-label={t("day")}
          dateFormat={DAY_FORMAT}
          onChange={date => onChange(date ? toDateString(date) : ANY)}
          placeholder={t("day")}
          value={parseDateString(value)}
        />
      </div>
    </>
  );
};

/** Chips or a menu per choice column, and a search box; kept in the URL. */
export const Filters = ({
  by,
  of: table,
  search,
}: {
  by: readonly string[];
  of: FeatureTable;
  search?: boolean;
}) => {
  const t = useTranslations("core.features");
  const site = useFeatureSite();
  const view = useTableView(table);
  const [filters, setFilter] = useFeatureFilters(table.name);
  const typing = React.useRef<ReturnType<typeof setTimeout>>(undefined);

  return (
    <div className="flex max-w-full flex-wrap items-center gap-2">
      {search && (
        <InputGroup className="w-full sm:w-64">
          <InputGroupAddon>
            <MagnifyingGlassIcon aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            aria-label={t("search")}
            defaultValue={filters.search}
            onChange={event => {
              const { value } = event.target;
              clearTimeout(typing.current);
              typing.current = setTimeout(() => {
                setFilter("search", value === "" ? null : value);
              }, 300);
            }}
            placeholder={t("search")}
            type="search"
          />
        </InputGroup>
      )}
      {by.map(key => {
        const { kind, label, options = [], table: target } = view.columns[key];
        const value = filters[key] ?? ANY;
        const change = (next: string) =>
          setFilter(key, next === ANY ? null : next);
        if (kind === "ref" && target !== undefined) {
          return (
            <ReferenceFilter
              key={key}
              label={label}
              onChange={change}
              target={target}
              value={value}
            />
          );
        }
        if (kind === "date" || kind === "datetime") {
          return (
            <TimeFilter
              key={key}
              label={label}
              onChange={change}
              value={value}
            />
          );
        }
        if (kind !== "choice" && kind !== "flag") {
          throw new Error(
            `Can’t filter ${table.name} by "${key}". Use a choice, flag, date, datetime or ref column.`,
          );
        }
        const values =
          kind === "flag"
            ? [
                { label: t("yes"), value: "true" },
                { label: t("no"), value: "false" },
              ]
            : optionsToFilterBy(site, table.name, key, options).map(value => ({
                label: choiceLabel(value),
                value,
              }));
        if (values.length < 2) return null;

        return kind === "choice" && values.length <= MAX_CHIPS ? (
          <ToggleGroup
            aria-label={label}
            className="max-w-full flex-wrap"
            key={key}
            onValueChange={([next]) => change(next ?? ANY)}
            size="sm"
            spacing={1}
            value={[value]}
            variant="outline"
          >
            {[{ label: t("all"), value: ANY }, ...values].map(item => (
              <ToggleGroupItem
                className="rounded-full px-3"
                key={item.value}
                value={item.value}
              >
                {item.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        ) : (
          <FilterMenu
            key={key}
            label={label}
            onChange={change}
            value={value}
            values={values}
          />
        );
      })}
    </div>
  );
};
