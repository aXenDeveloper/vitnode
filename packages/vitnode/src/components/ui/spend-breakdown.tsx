import { ChartBarIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { arc, pie } from "d3-shape";
import React from "react";

import type { BreakdownItem } from "./compact-breakdown";

import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "./card";
import { EmptyMessage } from "./empty";

export interface SpendBreakdownProps {
  /** Optional grouping or date controls. */
  action?: React.ReactNode;
  caption: string;
  className?: string;
  emptyLabel: string;
  footer?: React.ReactNode;
  /** A currency formatter shared by all amounts, including the total. */
  formatter: Intl.NumberFormat;
  /** Known, nonnegative costs in one currency. Use unique IDs or unique labels. */
  items: readonly BreakdownItem[];
  title: string;
}

const ring = arc<{ startAngle: number; endAngle: number }>()
  .innerRadius(40)
  .outerRadius(48)
  .cornerRadius(1.5);

/** Inspect a category's share by selecting its row. Select it again to return to the total. */
export function SpendBreakdown({
  action,
  caption,
  className,
  emptyLabel,
  footer,
  formatter,
  items,
  title,
}: SpendBreakdownProps) {
  const titleId = React.useId();
  const [selected, setSelected] = React.useState<string>();
  const percent = new Intl.NumberFormat(formatter.resolvedOptions().locale, {
    maximumFractionDigits: 1,
    style: "percent",
  });
  const ranked = items
    .filter(item => Number.isFinite(item.value) && item.value >= 0)
    .toSorted((a, b) => b.value - a.value)
    .map(({ color, id, label, value }, i) => ({
      color: color ?? `var(--chart-${(i % 5) + 1})`,
      id: id ?? label,
      label,
      value,
    }));
  const total = ranked.reduce((sum, item) => sum + item.value, 0);
  const active = ranked.find(item => item.id === selected);
  const slices = pie<(typeof ranked)[number]>()
    .sort(null)
    .value(item => item.value)(ranked.filter(item => item.value > 0));

  return (
    <Card
      aria-labelledby={titleId}
      className={cn("@container/spend", className)}
      role="group"
    >
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle id={titleId}>{title}</CardTitle>
          {action}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col items-center justify-center gap-3 @md/spend:flex-row @md/spend:gap-5">
        {ranked.length ? (
          <>
            <div className="relative grid aspect-square w-40 max-w-full shrink-0 place-items-center">
              <svg
                aria-hidden
                className="absolute inset-0 size-full"
                viewBox="-50 -50 100 100"
              >
                <circle
                  className="stroke-muted"
                  fill="none"
                  r="44"
                  strokeWidth="8"
                />
                {slices.map(slice => (
                  <path
                    className={cn(
                      "transition-opacity motion-reduce:transition-none",
                      active && active.id !== slice.data.id && "opacity-20",
                    )}
                    d={ring(slice) ?? undefined}
                    fill={slice.data.color}
                    key={slice.data.id}
                  />
                ))}
              </svg>
              <div className="flex w-[70%] min-w-0 flex-col items-center text-center">
                <strong className="text-lg tracking-tight tabular-nums">
                  {formatter.format(active?.value ?? total)}
                </strong>
                <span className="text-muted-foreground line-clamp-2 text-xs">
                  {active?.label ?? caption}
                </span>
              </div>
            </div>
            <ul className="w-full min-w-0 @md/spend:flex-1">
              {ranked.map(item => (
                <li key={item.id}>
                  <button
                    aria-pressed={item.id === selected}
                    className="focus-visible:outline-ring hover:bg-muted aria-pressed:bg-muted flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-start tabular-nums focus-visible:outline-2 pointer-coarse:min-h-11"
                    onClick={() =>
                      setSelected(item.id === selected ? undefined : item.id)
                    }
                    type="button"
                  >
                    <span
                      aria-hidden
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: item.color }}
                    />
                    <span
                      className="min-w-0 flex-1 truncate"
                      title={item.label}
                    >
                      {item.label}
                    </span>
                    <span className="font-medium">
                      {formatter.format(item.value)}
                    </span>
                    <span className="text-muted-foreground min-w-12 text-end text-xs">
                      {total ? percent.format(item.value / total) : "—"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <EmptyMessage
            illustration="chart"
            icon={<ChartBarIcon aria-hidden weight="duotone" />}
          >
            {emptyLabel}
          </EmptyMessage>
        )}
      </CardContent>
      {footer != null && <CardFooter>{footer}</CardFooter>}
    </Card>
  );
}
