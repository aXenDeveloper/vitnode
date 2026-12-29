import type { Icon as PhosphorIcon } from "@phosphor-icons/react";

import { cn } from "cn";
import React from "react";
import { useLocale } from "use-intl";

import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "./card";
import { NativeSelect, NativeSelectOption } from "./native-select";
import { SlidingNumber } from "./sliding-number";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./table";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";

/** An ordered category in a breakdown dimension. */
export interface BreakdownValue {
  /** CSS color for the swatch and stack. Defaults to the chart palette. */
  color?: string;
  /** Optional axis marker, repeated beside the row label. */
  icon?: PhosphorIcon;
  /** Localized category name. */
  label: string;
  /** Unique string matching the field on a record. */
  value: string;
}

/** A field that can group the bars or divide them into stacks. */
export interface BreakdownDimension {
  /** Record field name. The key "none" is reserved for unstacked bars. */
  key: string;
  /** Localized picker and table heading. */
  label: string;
  /** Categories in display order. Unlisted values are excluded. */
  values: readonly BreakdownValue[];
}

/** A record count or a sum of nonnegative values. */
export interface BreakdownMeasure {
  /** Numeric field to sum. Omit to count records. */
  field?: string;
  /** Optional number format for the totals and cells. */
  formatter?: Intl.NumberFormat;
  /** Unique picker value. */
  key: string;
  /** Localized picker and table heading. */
  label: string;
  /** Optional unit after the total, for example "h". */
  unit?: string;
}

/** Configuration for a self-contained, interactive breakdown card. */
export interface BreakdownChartProps {
  /** Additional classes on the Card. */
  className?: string;
  /** Initial measure key. Defaults to the first measure. */
  defaultMeasure?: string;
  /** Initial stacking dimension, or "none". Defaults to the first other dimension. */
  defaultSegment?: string;
  /** Initial grouping dimension. Defaults to the first dimension. */
  defaultSlice?: string;
  /** Available grouping fields. Provide at least one. */
  dimensions: readonly BreakdownDimension[];
  /** Localized picker labels and the unstacked option. */
  labels: { measure: string; none: string; segment: string; slice: string };
  /** Available metrics. Provide at least one. */
  measures: readonly BreakdownMeasure[];
  /** Flat records with string categories and numeric measures. */
  records: readonly Readonly<Record<string, unknown>>[];
  /** Heading and accessible name for the chart. */
  title: string;
}

const colorOf = (item: BreakdownValue, index: number) =>
  item.color ?? `var(--chart-${(index % 5) + 1})`;

const aggregate = (
  records: BreakdownChartProps["records"],
  measure: BreakdownMeasure,
  slice: BreakdownDimension,
  segment: BreakdownDimension | undefined,
  hidden: ReadonlySet<string>,
) => {
  const columns = segment?.values ?? [
    { value: measure.key, label: measure.label },
  ];
  const indexes = new Map(columns.map(({ value }, i) => [value, i]));
  // Keep each physical bar mounted as its category changes.
  const rows = slice.values.map((item, position) => ({
    ...item,
    position,
    total: 0,
    amounts: columns.map(() => 0),
  }));
  const byValue = new Map(rows.map(row => [row.value, row]));
  for (const record of records) {
    const group = record[slice.key];
    const stack = segment ? record[segment.key] : measure.key;
    const amount = measure.field ? record[measure.field] : 1;
    if (
      typeof group !== "string" ||
      typeof stack !== "string" ||
      typeof amount !== "number" ||
      !Number.isFinite(amount) ||
      amount < 0 ||
      (segment && hidden.has(stack))
    )
      continue;
    const row = byValue.get(group);
    const index = indexes.get(stack);
    if (!row || index === undefined) continue;
    row.amounts[index] += amount;
    row.total += amount;
  }

  const maximum = Math.max(0, ...rows.map(row => row.total));
  const magnitude =
    maximum > 0 && (measure.field || maximum >= 5)
      ? 10 ** Math.floor(Math.log10(maximum / 5))
      : 1;
  const step = Math.max(1, Math.ceil(maximum / 5 / magnitude)) * magnitude;
  return {
    columns: columns.map((item, index) => ({
      ...item,
      index,
      color: colorOf(item, index),
    })),
    rows,
    step,
    total: rows.reduce((sum, row) => sum + row.total, 0),
  };
};

const Picker = ({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  onChange: (value: string) => void;
  options: readonly { key: string; label: string }[];
  value: string;
}) => (
  <label className="flex min-w-0 flex-col gap-1">
    <span className="text-muted-foreground text-xs">{label}</span>
    <NativeSelect
      className="w-full"
      onChange={event => onChange(event.target.value)}
      size="sm"
      value={value}
    >
      {options.map(option => (
        <NativeSelectOption key={option.key} value={option.key}>
          {option.label}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  </label>
);

const Swatch = ({ color }: { color: string }) => (
  <span
    aria-hidden
    className="size-2 shrink-0 rounded-xs"
    style={{ backgroundColor: color }}
  />
);

/**
 * Groups records into stacked bars with a linked table. Focus a bar to read
 * its breakdown. Toggle legend entries to exclude them from every total.
 *
 * @example
 * <BreakdownChart title="Support" records={tickets} dimensions={dimensions}
 *   measures={[{ key: "count", label: "Tickets" }]}
 *   labels={{ measure: "Measure", slice: "Slice", segment: "Segment", none: "None" }} />
 */
export const BreakdownChart = ({
  className,
  defaultMeasure,
  defaultSegment,
  defaultSlice,
  dimensions,
  labels,
  measures,
  records,
  title,
}: BreakdownChartProps) => {
  const locale = useLocale();
  const number = React.useMemo(() => new Intl.NumberFormat(locale), [locale]);
  const [measureKey, setMeasure] = React.useState(defaultMeasure);
  const [sliceKey, setSlice] = React.useState(defaultSlice);
  const [segmentKey, setSegment] = React.useState(defaultSegment);
  const [hidden, setHidden] = React.useState(new Set<string>());
  const [active, setActive] = React.useState<string>();
  const data = React.useMemo(() => {
    const measure =
      measures.find(item => item.key === measureKey) ?? measures[0];
    const slice =
      dimensions.find(item => item.key === sliceKey) ?? dimensions[0];
    if (!measure || !slice) return null;
    const choices = dimensions.filter(item => item.key !== slice.key);
    const segment =
      segmentKey === "none"
        ? undefined
        : (choices.find(item => item.key === segmentKey) ?? choices[0]);
    return {
      measure,
      slice,
      choices,
      segment,
      ...aggregate(records, measure, slice, segment, hidden),
    };
  }, [records, measures, measureKey, dimensions, sliceKey, segmentKey, hidden]);
  if (!data) return null;

  const { measure, slice, choices, segment, columns, rows, step, total } = data;
  const visible = segment
    ? columns.filter(item => !hidden.has(item.value))
    : [];
  const formatter = measure.formatter ?? number;
  const changeSegment = (key: string) => {
    setSegment(key);
    setHidden(new Set());
  };

  return (
    <Card
      aria-label={title}
      className={cn("w-full", className)}
      data-slot="breakdown-chart"
      role="group"
    >
      <CardHeader className="flex flex-wrap items-baseline justify-between">
        <CardTitle>{title}</CardTitle>
        <output className="text-muted-foreground inline-flex items-baseline gap-1">
          <SlidingNumber
            className="text-card-foreground text-base font-semibold"
            formatter={formatter}
            value={total}
          />
          {measure.unit ?? measure.label}
        </output>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-2">
          <Picker
            label={labels.measure}
            onChange={setMeasure}
            options={measures}
            value={measure.key}
          />
          <Picker
            label={labels.slice}
            onChange={key => {
              if (key === segment?.key) changeSegment(slice.key);
              else setSegment(segment?.key ?? "none");
              setSlice(key);
            }}
            options={dimensions}
            value={slice.key}
          />
          <Picker
            label={labels.segment}
            onChange={changeSegment}
            options={[{ key: "none", label: labels.none }, ...choices]}
            value={segment?.key ?? "none"}
          />
        </div>
      </CardContent>
      <CardContent>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 py-2">
          <div
            aria-hidden
            className="col-start-1 row-start-1 flex h-50 flex-col justify-between"
          >
            {[5, 4, 3, 2, 1, 0].map(tick => (
              <span
                className="border-t border-dashed last:border-solid"
                key={tick}
              />
            ))}
          </div>
          <div
            aria-hidden
            className="text-muted-foreground col-start-2 row-start-1 flex h-50 flex-col items-end justify-between text-xs leading-none"
          >
            {[5, 4, 3, 2, 1, 0].map(tick => (
              <span className="flex h-0 items-center" key={tick}>
                <SlidingNumber formatter={number} value={tick * step} />
              </span>
            ))}
          </div>
          <div className="col-start-1 row-start-1 flex">
            {rows.map((row, index) => {
              const Icon = row.icon;
              let offset = 0;
              return (
                <Tooltip
                  key={row.position}
                  onOpenChange={open =>
                    setActive(current =>
                      open
                        ? row.value
                        : current === row.value
                          ? undefined
                          : current,
                    )
                  }
                >
                  <TooltipTrigger
                    aria-label={`${row.label}, ${measure.label} ${formatter.format(row.total)}`}
                    className={cn(
                      "ease-fluid focus-visible:outline-ring flex min-w-0 flex-1 flex-col items-center gap-2 rounded-sm transition-opacity duration-150 focus-visible:outline-2 motion-reduce:transition-none",
                      active !== undefined &&
                        active !== row.value &&
                        "opacity-40",
                    )}
                    delay={0}
                    type="button"
                  >
                    <span aria-hidden className="relative h-50 w-1/2 max-w-3">
                      {columns.map(column => {
                        const amount = row.amounts[column.index];
                        const transform = `translateY(${(-100 * offset) / (step * 5)}%) scaleY(${amount / (step * 5)})`;
                        offset += amount;
                        return (
                          <span
                            className="ease-fluid absolute inset-0 origin-bottom transition-[transform,background-color] duration-300 motion-reduce:transition-none"
                            key={column.index}
                            style={{ backgroundColor: column.color, transform }}
                          />
                        );
                      })}
                    </span>
                    {Icon ? (
                      <Icon
                        aria-hidden
                        className="size-4"
                        style={{ color: colorOf(row, index) }}
                        weight="duotone"
                      />
                    ) : (
                      <span className="text-muted-foreground max-w-full truncate text-xs">
                        {row.label}
                      </span>
                    )}
                  </TooltipTrigger>
                  <TooltipContent
                    className="flex-col items-stretch"
                    side="right"
                    variant="card"
                  >
                    <span className="flex justify-between gap-4 font-medium">
                      {row.label}
                      <span>{formatter.format(row.total)}</span>
                    </span>
                    {visible.map(column => (
                      <span
                        className="flex items-center gap-1.5"
                        key={column.value}
                      >
                        <Swatch color={column.color} />
                        {column.label}
                        <span className="ms-auto ps-2 tabular-nums">
                          {formatter.format(row.amounts[column.index])}
                        </span>
                      </span>
                    ))}
                  </TooltipContent>
                </Tooltip>
              );
            })}
          </div>
        </div>
      </CardContent>
      <Table aria-label={title} className="border-t">
        <TableHeader>
          <TableRow>
            <TableHead scope="col">{slice.label}</TableHead>
            <TableHead className="text-end" scope="col">
              {measure.label}
            </TableHead>
            {visible.map(column => (
              <TableHead className="text-end" key={column.value} scope="col">
                <span className="inline-flex items-center gap-1.5">
                  <Swatch color={column.color} />
                  {column.label}
                </span>
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, index) => {
            const Icon = row.icon;
            return (
              <TableRow
                className={cn(
                  active === row.value && "bg-muted text-foreground",
                )}
                key={row.value}
                onMouseEnter={() => setActive(row.value)}
                onMouseLeave={() => setActive(undefined)}
              >
                <TableHead
                  className="text-card-foreground text-sm font-normal"
                  scope="row"
                >
                  <span className="flex items-center gap-2">
                    {Icon && (
                      <Icon
                        aria-hidden
                        className="size-4"
                        style={{ color: colorOf(row, index) }}
                        weight="duotone"
                      />
                    )}
                    {row.label}
                  </span>
                </TableHead>
                <TableCell className="text-end font-medium">
                  <SlidingNumber formatter={formatter} value={row.total} />
                </TableCell>
                {visible.map(column => (
                  <TableCell
                    className="text-muted-foreground text-end"
                    key={column.value}
                  >
                    <SlidingNumber
                      formatter={formatter}
                      value={row.amounts[column.index]}
                    />
                  </TableCell>
                ))}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      {segment && (
        <CardFooter className="gap-1">
          {columns.map(column => (
            <button
              aria-pressed={!hidden.has(column.value)}
              className="ease-fluid focus-visible:outline-ring hover:text-foreground inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-sm px-1.5 text-xs transition-opacity duration-150 focus-visible:outline-2 aria-[pressed=false]:line-through aria-[pressed=false]:opacity-50 pointer-coarse:min-h-11"
              key={column.value}
              onClick={() =>
                setHidden(previous => {
                  const next = new Set(previous);
                  if (!next.delete(column.value)) next.add(column.value);
                  return next;
                })
              }
              type="button"
            >
              <Swatch color={column.color} />
              {column.label}
            </button>
          ))}
        </CardFooter>
      )}
    </Card>
  );
};
