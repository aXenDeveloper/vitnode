import { Radio } from "@base-ui/react/radio";
import { ArrowDownIcon, ArrowUpIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import { MotionFeatures } from "@/components/motion-features";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

import { Badge } from "./badge";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "./card";
import { RadioGroup } from "./radio-group";
import { SlidingNumber } from "./sliding-number";

/** One part of the total shown by {@link CompactBreakdown}. */
export interface BreakdownItem {
  /** CSS color for the segment and marker. Defaults to the chart palette in input order. */
  color?: string;
  /** Stable key across periods. Defaults to the label, which must then be unique. */
  id?: string;
  /** Name shown in the ranked list and when inspecting this part. */
  label: string;
  /** Nonnegative amount in the same units as the other parts. */
  value: number;
}

/** Data and presentation options for {@link CompactBreakdown}. */
export interface CompactBreakdownProps {
  /** Extra classes for the card. */
  className?: string;
  /** Initial uncontrolled selection. Defaults to the first period. */
  defaultPeriod?: string;
  /** Percentage change from the previous period, e.g. 8.1 for an 8.1% increase. */
  delta?: number;
  /** Replaces the largest part summary. Pass null to hide the footer. */
  footer?: React.ReactNode;
  /** Formats the total and row amounts. Its locale also controls percentages. */
  formatter?: Intl.NumberFormat;
  /** Parts for the current period. Keep input order stable for the bar. */
  items: readonly BreakdownItem[];
  /** Label before the leading part in the default footer. */
  largestLabel?: string;
  /** Supply the matching items and delta when the selection changes. */
  onPeriodChange?: (id: string) => void;
  /** Controlled period ID. */
  period?: string;
  /** Accessible name of the period selector. */
  periodLabel?: string;
  /** Optional periods with unique IDs and short display labels. */
  periods?: readonly { id: string; label: string }[];
  /** Visible heading and accessible name of the group. */
  title: string;
  /** Caption under the total. */
  totalLabel?: string;
}

const movement = { duration: 0.25, ease: "easeInOut" } as const;

/**
 * Splits a total into a segmented bar and independently ranked rows.
 * Hover a segment or focus a row to inspect its contribution.
 *
 * @example
 * <CompactBreakdown title="New members" items={[{ label: "Invites", value: 42 }, { label: "Search", value: 28 }]} />
 */
export const CompactBreakdown = ({
  className,
  defaultPeriod,
  delta,
  footer,
  formatter: suppliedFormatter,
  items,
  largestLabel: suppliedLargest,
  onPeriodChange,
  period,
  periodLabel: suppliedPeriod,
  periods,
  title,
  totalLabel: suppliedTotal,
}: CompactBreakdownProps) => {
  const titleId = React.useId();
  const t = useTranslations("core.global.card");
  const userLocale = useLocale();
  const formatter = React.useMemo(
    () =>
      suppliedFormatter ??
      new Intl.NumberFormat(userLocale, { maximumFractionDigits: 0 }),
    [suppliedFormatter, userLocale],
  );
  const largestLabel = suppliedLargest ?? t("largest");
  const periodLabel = suppliedPeriod ?? t("period");
  const totalLabel = suppliedTotal ?? t("total");
  const reduced = useReducedMotion(true);
  const [selection, setSelection] = React.useState(defaultPeriod);
  const selected = period ?? selection ?? periods?.[0]?.id;
  const [hovered, setHovered] = React.useState<string>();
  const [focused, setFocused] = React.useState<string>();
  const { share, change } = React.useMemo(() => {
    const { locale } = formatter.resolvedOptions();
    return {
      share: new Intl.NumberFormat(locale, { style: "percent" }),
      change: new Intl.NumberFormat(locale, {
        style: "percent",
        maximumFractionDigits: 1,
      }),
    };
  }, [formatter]);

  const parts = items.map(({ id, label, value, color }, index) => ({
    id: id ?? label,
    label,
    value: Number.isFinite(value) && value > 0 ? value : 0,
    color: color ?? `var(--chart-${(index % 5) + 1})`,
  }));
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  const ranked = parts.toSorted((a, b) => b.value - a.value);
  const active = parts.find(part => part.id === (hovered ?? focused));
  const leading = ranked[0];
  const transition = reduced ? { duration: 0 } : movement;
  const summary =
    footer === undefined && total > 0 && leading ? (
      <span>
        {largestLabel}{" "}
        <span className="text-foreground font-medium">{leading.label}</span>
      </span>
    ) : (
      footer
    );

  return (
    <MotionFeatures withLayoutAndDrag>
      <Card
        aria-labelledby={titleId}
        className={cn("@container/breakdown w-full max-w-90", className)}
        role="group"
      >
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle id={titleId}>{title}</CardTitle>
            {periods?.length ? (
              <RadioGroup
                aria-label={periodLabel}
                className="bg-muted text-muted-foreground flex w-fit max-w-full flex-wrap gap-0.5 rounded-lg p-0.75"
                onKeyDown={event => {
                  if (event.key !== "Home" && event.key !== "End") return;
                  event.preventDefault();
                  const radios =
                    event.currentTarget.querySelectorAll<HTMLElement>(
                      '[role="radio"]',
                    );
                  const target =
                    radios[event.key === "Home" ? 0 : radios.length - 1];
                  target?.focus();
                  target?.click();
                }}
                onValueChange={(id: string) => {
                  setSelection(id);
                  onPeriodChange?.(id);
                }}
                value={selected}
              >
                {periods.map(({ id, label }) => (
                  <Radio.Root
                    className="focus-visible:outline-ring hover:text-foreground data-checked:text-foreground relative isolate inline-flex h-6.5 min-w-8 cursor-pointer items-center justify-center rounded-md px-2.5 text-xs font-medium focus-visible:outline-2 focus-visible:-outline-offset-2 pointer-coarse:h-11 pointer-coarse:min-w-11"
                    key={id}
                    value={id}
                  >
                    {id === selected && (
                      <m.span
                        aria-hidden
                        className="bg-card dark:bg-input shadow-segment absolute inset-0 -z-10 rounded-[inherit]"
                        layoutId={`${titleId}-period`}
                        transition={transition}
                      />
                    )}
                    {label}
                  </Radio.Root>
                ))}
              </RadioGroup>
            ) : null}
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col gap-3">
            <div>
              <div className="flex min-h-8 flex-wrap items-center gap-2">
                <SlidingNumber
                  className="text-2xl font-semibold tracking-tight"
                  formatter={formatter}
                  value={active?.value ?? total}
                />
                {delta !== undefined && Number.isFinite(delta) && (
                  <Badge
                    aria-hidden={!!active}
                    className={cn(
                      "transition-opacity duration-150",
                      active && "opacity-0",
                    )}
                    variant={
                      delta === 0
                        ? "secondary"
                        : delta > 0
                          ? "success"
                          : "destructive"
                    }
                  >
                    {delta !== 0 &&
                      (delta > 0 ? (
                        <ArrowUpIcon aria-hidden />
                      ) : (
                        <ArrowDownIcon aria-hidden />
                      ))}
                    <span className="sr-only">
                      {delta < 0 ? "−" : delta > 0 ? "+" : ""}
                    </span>
                    <SlidingNumber
                      formatter={change}
                      value={Math.abs(delta) / 100}
                    />
                  </Badge>
                )}
              </div>
              <div className="text-muted-foreground truncate text-sm leading-5">
                {active?.label ?? totalLabel}
              </div>
            </div>
            <div
              aria-hidden
              className="empty:bg-muted flex h-2 gap-0.5 rounded-sm"
            >
              {parts
                .filter(part => part.value > 0)
                .map(part => (
                  <m.div
                    className="min-w-0 basis-0"
                    key={part.id}
                    layout={!reduced}
                    onPointerEnter={() => setHovered(part.id)}
                    onPointerLeave={() => setHovered(undefined)}
                    style={{ flexGrow: part.value / total }}
                    transition={transition}
                  >
                    <div
                      className={cn(
                        "ease-fluid size-full rounded-xs transition-[translate,opacity] duration-150 motion-reduce:transition-none",
                        active &&
                          (active.id === part.id
                            ? "motion-safe:-translate-y-0.5"
                            : "opacity-40"),
                      )}
                      style={{ backgroundColor: part.color }}
                    />
                  </m.div>
                ))}
            </div>
            <ul>
              <AnimatePresence initial={false}>
                {ranked.map(part => (
                  <m.li
                    animate={{ gridTemplateRows: "1fr", opacity: 1 }}
                    className="bg-card text-card-foreground focus-visible:outline-ring grid overflow-hidden rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2"
                    exit={{
                      gridTemplateRows: "0fr",
                      opacity: 0,
                      transition: {
                        duration: reduced ? 0 : 0.15,
                        ease: "easeOut",
                      },
                    }}
                    initial={{ gridTemplateRows: "0fr", opacity: 0 }}
                    key={part.id}
                    layout={reduced ? false : "position"}
                    onBlur={() => setFocused(undefined)}
                    onFocus={() => setFocused(part.id)}
                    onPointerEnter={() => setHovered(part.id)}
                    onPointerLeave={() => setHovered(undefined)}
                    tabIndex={0}
                    transition={transition}
                  >
                    <div className="min-h-0 overflow-hidden">
                      <div
                        className={cn(
                          "flex min-h-8 items-center gap-2 transition-opacity duration-150 pointer-coarse:min-h-11",
                          active && active.id !== part.id && "opacity-50",
                        )}
                      >
                        <span
                          aria-hidden
                          className="size-2 shrink-0 rounded-xs"
                          style={{ backgroundColor: part.color }}
                        />
                        <span className="min-w-0 flex-1 truncate">
                          {part.label}
                        </span>
                        <SlidingNumber
                          className="font-medium"
                          formatter={formatter}
                          value={part.value}
                        />
                        <span className="text-muted-foreground sr-only @min-[15.5rem]/breakdown:not-sr-only @min-[15.5rem]/breakdown:w-10 @min-[15.5rem]/breakdown:text-end">
                          <SlidingNumber
                            formatter={share}
                            value={total ? part.value / total : 0}
                          />
                        </span>
                      </div>
                    </div>
                  </m.li>
                ))}
              </AnimatePresence>
            </ul>
          </div>
        </CardContent>
        {summary != null && <CardFooter className="pb-2">{summary}</CardFooter>}
      </Card>
    </MotionFeatures>
  );
};
