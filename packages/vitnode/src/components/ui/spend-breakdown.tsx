import { ChartBarIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";

import { EmptyMessage } from "./empty";
import { FEEDBACK_TONE_TEXT } from "./feedback-tone";
import { SlidingNumber } from "./sliding-number";
import { StackedBar } from "./stacked-bar";
import { SwapList } from "./swap-list";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";
import { ValueSwap } from "./value-swap";

/** A model, provider or other split shared by every row. */
export interface SpendSeries {
  /** CSS color. Defaults to the chart palette in input order. */
  color?: string;
  id: string;
  label: string;
}

/** One row: a feature, a step of a run or a model. */
export interface SpendItem {
  /** CSS color of a row without `parts`. Defaults to the chart palette in input order. */
  color?: string;
  /** Stable key. Defaults to the label, which must then be unique. */
  id?: string;
  label: string;
  /** Nonnegative costs per series, by series ID. An empty list hasn’t started. */
  parts?: readonly { id: string; value: number }[];
  /** Nonnegative cost of a row without `parts`. Leave it out for a row that hasn’t started. */
  value?: number;
}

export interface SpendBreakdownProps extends Omit<
  React.ComponentProps<"div">,
  "children" | "title"
> {
  /** Grouping controls beside `heading`. */
  action?: React.ReactNode;
  /** Draws a line on the total bar and hatches the track past it. Needs `labels`. */
  budget?: number;
  /** Shown across from the total when there is no `budget`, e.g. the date range. */
  caption?: string;
  emptyLabel: string;
  /** A currency formatter shared by all amounts, including the total. */
  formatter: Intl.NumberFormat;
  /** Title of the rows, e.g. "By step". */
  heading?: React.ReactNode;
  /** Costs in one currency, in the order shown. */
  items: readonly SpendItem[];
  /** Translated text for the budget. Amounts arrive formatted. */
  labels?: {
    /** Names the budget line. */
    budget: string;
    left: (left: string, budget: string) => string;
    over: (over: string, budget: string) => string;
  };
  /** Keeps the row bars on one scale while costs still arrive. Defaults to the largest row. */
  rowMax?: number;
  /** Splits every row by the `id` of its `parts` and adds a legend. */
  series?: readonly SpendSeries[];
}

const cost = (value: number | undefined) =>
  value !== undefined && Number.isFinite(value) && value > 0 ? value : 0;

const chartColor = (index: number) => `var(--chart-${(index % 5) + 1})`;

const Dot = ({ color }: { color: string }) => (
  <span
    aria-hidden
    className="size-2 shrink-0 rounded-full"
    style={{ backgroundColor: color }}
  />
);

/**
 * What something cost: the total as one split bar, then a row per step, feature
 * or model. Select a legend entry, or a row when there is no `series`, to see
 * its share; select it again to return to the total. Place it in a `CardContent`.
 *
 * @example
 * <SpendBreakdown aria-label="March AI spending" caption="1 – 31 March" emptyLabel="No usage" formatter={usd} items={[{ label: "Summaries", value: 9 }]} />
 */
export const SpendBreakdown = ({
  action,
  budget,
  caption,
  className,
  emptyLabel,
  formatter,
  heading,
  items,
  labels,
  rowMax,
  series,
  ...props
}: SpendBreakdownProps) => {
  const [selected, setSelected] = React.useState<string>();
  const percent = React.useMemo(
    () =>
      new Intl.NumberFormat(formatter.resolvedOptions().locale, {
        maximumFractionDigits: 1,
        style: "percent",
      }),
    [formatter],
  );

  const rows = items
    .filter(
      item =>
        item.value === undefined ||
        (Number.isFinite(item.value) && item.value >= 0),
    )
    .map((item, index) => {
      const values = new Map(
        item.parts?.map(part => [part.id, cost(part.value)]),
      );

      return {
        color: item.color ?? chartColor(index),
        id: item.id ?? item.label,
        label: item.label,
        pending: series ? !item.parts?.length : item.value === undefined,
        value: series
          ? series.reduce((sum, { id }) => sum + (values.get(id) ?? 0), 0)
          : cost(item.value),
        values,
      };
    });
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  const scale = Math.max(rowMax ?? 0, ...rows.map(row => row.value));

  // What the colors stand for: the series, or the rows when there is none.
  const keys = series
    ? series.map((item, index) => ({
        color: item.color ?? chartColor(index),
        id: item.id,
        label: item.label,
        value: rows.reduce(
          (sum, row) => sum + (row.values.get(item.id) ?? 0),
          0,
        ),
      }))
    : rows;
  const active = keys.find(key => key.id === selected);
  const toggle = (id: string) => {
    setSelected(id === active?.id ? undefined : id);
  };

  if (rows.length === 0) {
    return (
      <div className={className} data-slot="spend-breakdown" {...props}>
        <EmptyMessage
          icon={<ChartBarIcon aria-hidden weight="duotone" />}
          illustration="chart"
        >
          {emptyLabel}
        </EmptyMessage>
      </div>
    );
  }

  const isOver = budget !== undefined && total > budget;
  const budgetText =
    budget !== undefined && labels
      ? isOver
        ? labels.over(
            formatter.format(total - budget),
            formatter.format(budget),
          )
        : labels.left(
            formatter.format(budget - total),
            formatter.format(budget),
          )
      : caption;
  const aside = active
    ? `${active.label} · ${total ? percent.format(active.value / total) : "—"}`
    : budgetText;
  // Room for the hatched part past the budget line.
  const max = budget === undefined ? total : Math.max(budget * 1.08, total);

  return (
    <div
      className={cn(
        "@container/spend flex min-w-0 flex-col gap-4 text-sm",
        className,
      )}
      data-slot="spend-breakdown"
      role="group"
      {...props}
    >
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <strong
            className={cn(
              "text-2xl leading-8 font-semibold tracking-tight transition-colors duration-150 motion-reduce:transition-none",
              isOver && !active && FEEDBACK_TONE_TEXT.destructive,
            )}
          >
            <SlidingNumber
              formatter={formatter}
              value={active?.value ?? total}
            />
          </strong>
          {aside !== undefined && (
            <span
              className={cn(
                "text-muted-foreground min-w-0 transition-colors duration-150 motion-reduce:transition-none",
                isOver && !active && FEEDBACK_TONE_TEXT.destructive,
              )}
            >
              <ValueSwap swapKey={active?.id ?? "total"}>
                <span className="min-w-0 wrap-anywhere">{aside}</span>
              </ValueSwap>
            </span>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          {budget !== undefined && labels && (
            <div
              aria-hidden
              className="text-muted-foreground overflow-x-clip text-xs"
            >
              <div
                className="ease-fluid text-end transition-transform duration-300 motion-reduce:transition-none"
                style={{
                  transform: `translateX(${(budget / max) * 100 - 100}%)`,
                }}
              >
                {labels.budget}
              </div>
            </div>
          )}
          <StackedBar
            hatched
            marker={budget === undefined ? undefined : budget / max}
            markerClassName={isOver ? "bg-destructive" : undefined}
            max={max}
            parts={keys.map(key => ({
              color: key.color,
              dimmed: active !== undefined && active.id !== key.id,
              id: key.id,
              value: key.value,
            }))}
          />
        </div>
        {series && (
          <ul className="-mx-1.5 flex flex-wrap gap-x-1">
            {keys.map(key => (
              <li className="min-w-0" key={key.id}>
                <button
                  aria-pressed={key.id === active?.id}
                  className={cn(
                    "focus-visible:outline-ring hover:bg-muted aria-pressed:bg-muted flex min-h-7 max-w-full cursor-pointer items-center gap-1.5 rounded-md px-1.5 text-start text-xs transition-[background-color,opacity] duration-150 focus-visible:outline-2 motion-reduce:transition-none pointer-coarse:min-h-11",
                    active && active.id !== key.id && "opacity-50",
                  )}
                  onClick={() => toggle(key.id)}
                  type="button"
                >
                  <Dot color={key.color} />
                  <span className="min-w-0 font-medium">{key.label}</span>
                  <SlidingNumber
                    className="text-muted-foreground"
                    formatter={formatter}
                    value={key.value}
                  />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-col gap-1.5 border-t pt-3">
        {(heading !== undefined || action !== undefined) && (
          <div className="flex min-h-9 flex-wrap items-center justify-between gap-2">
            <span className="font-medium">{heading}</span>
            {action}
          </div>
        )}
        <SwapList
          className="grid grid-cols-[minmax(0,1fr)_auto] @sm/spend:grid-cols-[fit-content(45%)_minmax(3rem,1fr)_minmax(3.5rem,auto)_auto]"
          swapKey={rows.map(row => row.id).join("|")}
        >
          {rows.map(row => {
            const shown =
              series && active ? (row.values.get(active.id) ?? 0) : row.value;
            const bar = (
              <StackedBar
                max={scale}
                parts={(series ? keys : [row]).map(key => ({
                  color: key.color,
                  dimmed: active !== undefined && active.id !== key.id,
                  id: key.id,
                  value: series ? (row.values.get(key.id) ?? 0) : key.value,
                }))}
              />
            );
            const cells = (
              <>
                <span
                  className={cn(
                    "ease-fluid flex min-w-0 items-center gap-2 transition-[color,opacity] duration-150 motion-reduce:transition-none",
                    row.pending && "text-muted-foreground",
                    !series &&
                      active !== undefined &&
                      active.id !== row.id &&
                      "opacity-50",
                  )}
                >
                  {!series && <Dot color={row.color} />}
                  <span className="min-w-0 wrap-anywhere">{row.label}</span>
                </span>
                {series ? (
                  <Tooltip disabled={row.pending}>
                    <TooltipTrigger
                      render={
                        <div className="order-2 col-span-full py-1 @sm/spend:order-none @sm/spend:col-span-1" />
                      }
                    >
                      {bar}
                    </TooltipTrigger>
                    <TooltipContent variant="card">
                      <span className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1">
                        {keys
                          .filter(key => row.values.get(key.id))
                          .map(key => (
                            <React.Fragment key={key.id}>
                              <span className="flex items-center gap-1.5">
                                <Dot color={key.color} />
                                {key.label}
                              </span>
                              <span className="text-end font-medium tabular-nums">
                                {formatter.format(row.values.get(key.id) ?? 0)}
                              </span>
                            </React.Fragment>
                          ))}
                      </span>
                    </TooltipContent>
                  </Tooltip>
                ) : (
                  <span className="order-2 py-1 @sm/spend:order-none">
                    {bar}
                  </span>
                )}
                <span
                  className={cn(
                    "order-1 flex justify-end text-end tabular-nums @sm/spend:order-none",
                    series && "@sm/spend:col-span-2",
                    !series && "font-medium",
                  )}
                >
                  <ValueSwap swapKey={row.pending ? "pending" : "cost"}>
                    {row.pending ? (
                      "–"
                    ) : (
                      <SlidingNumber formatter={formatter} value={shown} />
                    )}
                  </ValueSwap>
                </span>
                {!series && (
                  <span className="text-muted-foreground order-3 min-w-11 text-end text-xs tabular-nums @sm/spend:order-none">
                    {total ? (
                      <SlidingNumber
                        formatter={percent}
                        value={row.value / total}
                      />
                    ) : (
                      "—"
                    )}
                  </span>
                )}
              </>
            );
            const grid =
              "col-span-full grid min-h-9 w-full grid-cols-subgrid content-center items-center gap-x-3 gap-y-1 py-1.5";

            return series ? (
              <li className={grid} key={row.id}>
                {cells}
              </li>
            ) : (
              <li className="col-span-full grid grid-cols-subgrid" key={row.id}>
                <button
                  aria-pressed={row.id === active?.id}
                  className={cn(
                    grid,
                    "focus-visible:outline-ring hover:bg-muted aria-pressed:bg-muted -mx-2 w-auto cursor-pointer rounded-md px-2 text-start transition-[background-color] duration-150 focus-visible:outline-2 motion-reduce:transition-none pointer-coarse:min-h-11",
                  )}
                  onClick={() => toggle(row.id)}
                  type="button"
                >
                  {cells}
                </button>
              </li>
            );
          })}
        </SwapList>
      </div>
      {budget !== undefined && labels && (
        <span className="sr-only" role="status">
          {`${formatter.format(total)}, ${budgetText}`}
        </span>
      )}
    </div>
  );
};
