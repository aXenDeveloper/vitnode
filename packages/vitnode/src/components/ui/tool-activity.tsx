import { LightningIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { useLocale } from "use-intl";

import { Card, CardAction, CardContent, CardHeader, CardTitle } from "./card";
import { SlidingNumber } from "./sliding-number";
import { countFormatter } from "./sliding-number-utils";

/** Daily call counts for a single tool. */
export interface ToolActivitySeries {
  /** Nonnegative counts in day order. Missing entries count as zero. */
  calls: readonly number[];
  /** Unique, localized tool name. */
  name: string;
}

/** Data and localized labels for a tool usage card. */
export interface ToolActivityProps {
  /** Optional control at the end of the heading. */
  action?: React.ReactNode;
  /** Extra classes on the frame. */
  className?: string;
  /** Unique short labels from oldest to newest, ideally 7–21 days. */
  days: readonly string[];
  /** Heading icon. Defaults to a lightning bolt. */
  icon?: React.ReactNode;
  /** Description of the period and tools, for example "14 days · 5 tools". */
  summary: string;
  /** Heading and accessible name of the grid. */
  title: string;
  /** Label for the last day's total, for example "Today". */
  today: string;
  /** One row per tool, ideally up to six. */
  tools: readonly ToolActivitySeries[];
  /** Unit after the total, for example "calls". */
  unit: string;
}

const colors = [
  "bg-chart-1",
  "bg-chart-5",
  "bg-chart-4",
  "bg-chart-2",
  "bg-chart-3",
];

interface Cell {
  column: number;
  row: number;
}

/**
 * Compares daily activity against each tool's own peak. Hover, touch or use
 * the arrow keys to inspect a cell. Escape restores the day labels.
 * @example
 * <ToolActivity title="Research" days={["Mon", "Tue", "Wed"]}
 *   tools={[{ name: "Search", calls: [12, 0, 27] }]}
 *   today="Today" unit="calls" summary="3 days · 1 tool" />
 */
export const ToolActivity = ({
  action,
  className,
  days,
  icon,
  summary,
  title,
  today,
  tools,
  unit,
}: ToolActivityProps) => {
  const id = React.useId();
  const locale = useLocale();
  const [cursor, setCursor] = React.useState<Cell | null>(null);
  const last = days.length - 1;
  const active =
    cursor && cursor.column <= last && cursor.row < tools.length
      ? cursor
      : null;
  const selected = active && tools[active.row];
  const rows = tools.map(tool => {
    const values = days.map((_, day) => tool.calls[day] ?? 0);
    return { name: tool.name, peak: Math.max(1, ...values), values };
  });
  const total = rows.reduce(
    (sum, row) => row.values.reduce((n, value) => n + value, sum),
    0,
  );
  const latest = rows.reduce((sum, row) => sum + (row.values[last] ?? 0), 0);
  const formatter = countFormatter(locale, false);
  const tickStep = Math.max(1, Math.ceil(days.length / 4));
  const move = (event: React.KeyboardEvent<HTMLDivElement>) => {
    let { column, row } = active ?? { column: last, row: 0 };
    switch (event.key) {
      case "ArrowDown":
        row = Math.min(tools.length - 1, row + 1);
        break;
      case "ArrowLeft":
        column = Math.max(0, column - 1);
        break;
      case "ArrowRight":
        column = Math.min(last, column + 1);
        break;
      case "ArrowUp":
        row = Math.max(0, row - 1);
        break;
      case "End":
        column = last;
        break;
      case "Escape":
        if (!active) return;
        event.stopPropagation();
        setCursor(null);
        return;
      case "Home":
        column = 0;
        break;
      default:
        return;
    }
    event.preventDefault();
    setCursor({ column, row });
  };

  return (
    <Card
      className={cn("@container/activity w-full", className)}
      data-slot="tool-activity"
      variant="secondary"
    >
      <CardHeader className="px-2 pt-1.5 pb-2.5">
        <CardTitle className="flex items-center gap-2">
          <span className="bg-card text-warn ring-border grid size-7 shrink-0 place-items-center rounded-md shadow-xs ring-1">
            {icon ?? (
              <LightningIcon aria-hidden className="size-4" weight="duotone" />
            )}
          </span>
          {title}
        </CardTitle>
        {action && <CardAction>{action}</CardAction>}
      </CardHeader>
      <CardContent className="grid min-h-37.5 grid-cols-[2fr_3fr] overflow-hidden p-0">
        <div className="flex min-w-0 flex-col items-start justify-center gap-1 border-e px-2 @min-[25rem]/activity:px-4">
          <span className="ring-border inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium shadow-xs ring-1">
            <span className="truncate">{today}</span>
            <span aria-hidden className="text-muted-foreground">
              ·
            </span>
            <SlidingNumber
              className="text-chart-5"
              formatter={countFormatter(locale, latest >= 10000)}
              value={latest}
            />
          </span>
          <div className="flex flex-wrap items-baseline gap-x-1 text-base font-semibold @min-[25rem]/activity:text-lg">
            <SlidingNumber
              formatter={countFormatter(locale, total >= 100000)}
              value={total}
            />
            <span className="text-muted-foreground font-normal">{unit}</span>
          </div>
          <span className="text-muted-foreground text-xs">{summary}</span>
        </div>
        {rows.length && days.length ? (
          <div
            aria-activedescendant={
              active ? `${id}-${active.row}-${active.column}` : undefined
            }
            aria-label={title}
            className="focus-visible:outline-ring flex min-w-0 flex-col justify-center rounded-e-lg px-2 py-4 -outline-offset-2 focus-visible:outline-2 @min-[25rem]/activity:px-3.5"
            onBlur={() => setCursor(null)}
            onFocus={() =>
              setCursor(current => current ?? { column: last, row: 0 })
            }
            onKeyDown={move}
            onPointerLeave={event => {
              if (
                event.pointerType === "mouse" &&
                !event.currentTarget.matches(":focus-visible")
              )
                setCursor(null);
            }}
            role="grid"
            tabIndex={0}
          >
            {rows.map(({ name, peak, values }, row) => (
              <div className="flex h-4.5 items-stretch" key={name} role="row">
                {values.map((value, column) => {
                  const picked =
                    active?.row === row && active.column === column;
                  const dim =
                    active && active.row !== row && active.column !== column;
                  return (
                    <div
                      aria-label={`${name}, ${days[column]}, ${formatter.format(value)} ${unit}`}
                      className="grid min-w-0 flex-1 place-items-center"
                      id={`${id}-${row}-${column}`}
                      key={days[column]}
                      onPointerEnter={() => setCursor({ row, column })}
                      role="gridcell"
                    >
                      <span
                        className={cn(
                          "ease-fluid aspect-square w-3/5 max-w-1.5 rounded-full transition-[opacity,scale,background-color] duration-150 in-focus-visible:transition-none motion-reduce:transition-opacity @min-[25rem]/activity:max-w-2",
                          value
                            ? colors[row % colors.length]
                            : "bg-foreground/10",
                          picked &&
                            "ring-foreground ring-offset-card ring-1 ring-offset-2 motion-safe:scale-110",
                        )}
                        style={{
                          opacity: picked
                            ? 1
                            : (dim ? 0.18 : 1) *
                              (value ? 0.3 + (0.7 * value) / peak : 1),
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            ))}
            <div
              aria-hidden
              className="text-muted-foreground flex h-6 items-center justify-center pt-2 text-xs tabular-nums"
            >
              {active && selected ? (
                <span className="flex min-w-0 items-center gap-1">
                  <span className="truncate">{selected.name}</span>
                  <span className="shrink-0">
                    · {days[active.column]} ·{" "}
                    {formatter.format(selected.calls[active.column] ?? 0)}{" "}
                    {unit}
                  </span>
                </span>
              ) : (
                days.map((day, column) => (
                  <span
                    className="flex min-w-0 flex-1 justify-center whitespace-nowrap"
                    key={day}
                  >
                    {(last - column) % tickStep === 0 && day}
                  </span>
                ))
              )}
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
};
