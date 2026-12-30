import { BellIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { useLocale } from "use-intl";

import { Badge } from "./badge";
import { FEEDBACK_TONE_TEXT } from "./feedback-tone";
import { Slider } from "./slider";
import { SlidingNumber } from "./sliding-number";
import { StackedBar } from "./stacked-bar";
import { SwapList } from "./swap-list";
import { ValueSwap } from "./value-swap";

type Tone = "alert" | "normal" | "over";

const TONE_COLOR: Record<Tone, string> = {
  alert: "var(--chart-2)",
  normal: "var(--primary)",
  over: "var(--destructive)",
};

const TONE_BADGE = {
  alert: "warning",
  normal: "secondary",
  over: "destructive",
} as const;

const toneOf = (value: number, limit: number, alertAt?: number): Tone => {
  if (value > limit) return "over";

  return alertAt !== undefined && value / limit >= alertAt ? "alert" : "normal";
};

const isUsable = (value: number, limit: number) =>
  Number.isSafeInteger(limit) &&
  limit > 0 &&
  Number.isSafeInteger(value) &&
  value >= 0;

const useFormats = () => {
  const locale = useLocale();

  return React.useMemo(
    () => ({
      compact: new Intl.NumberFormat(locale, {
        maximumFractionDigits: 1,
        notation: "compact",
      }),
      full: new Intl.NumberFormat(locale),
      locale,
      percent: new Intl.NumberFormat(locale, {
        maximumFractionDigits: 0,
        style: "percent",
      }),
    }),
    [locale],
  );
};

const meterProps = (
  label: string,
  value: number,
  limit: number,
  valueText: string,
) =>
  ({
    "aria-label": label,
    "aria-valuemax": limit,
    "aria-valuemin": 0,
    "aria-valuenow": Math.min(value, limit),
    "aria-valuetext": valueText,
    role: "meter",
  }) as const;

export interface TokenMeterProps {
  /** Share of the limit, from 0 to 1, that turns the meter amber. Leave it out for no warning. */
  alertAt?: number;
  className?: string;
  /** A translated name identifying which tokens are counted. */
  label: string;
  limit: number;
  /** Token count in the same units as the limit. */
  value: number;
}

/**
 * One token count against its limit, on one line. The count and percentage keep
 * going past the limit while the bar stays full.
 */
export const TokenMeter = ({
  alertAt,
  className,
  label,
  limit,
  value,
}: TokenMeterProps) => {
  const { full, percent } = useFormats();
  if (!isUsable(value, limit)) return null;

  const tone = toneOf(value, limit, alertAt);

  return (
    <div
      {...meterProps(
        label,
        value,
        limit,
        `${full.format(value)} / ${full.format(limit)}`,
      )}
      className={cn("flex flex-wrap items-center gap-x-3 gap-y-1.5", className)}
      data-slot="token-meter"
    >
      <StackedBar
        className="h-1.5 min-w-16 flex-1"
        marker={alertAt}
        max={limit}
        parts={[{ color: TONE_COLOR[tone], id: "value", value }]}
      />
      <span
        aria-hidden
        className="text-muted-foreground inline-flex items-center gap-1 text-xs tabular-nums"
        dir="ltr"
      >
        <SlidingNumber
          className="text-foreground font-medium"
          formatter={full}
          value={value}
        />
        <span>/</span>
        {full.format(limit)}
      </span>
      <Badge
        aria-hidden
        className="min-w-13"
        dot={false}
        variant={TONE_BADGE[tone]}
      >
        <SlidingNumber formatter={percent} value={value / limit} />
      </Badge>
    </div>
  );
};

/** One agent, team or feature with its own share of the budget. */
export interface TokenBudgetItem {
  /** Secondary text after the name, such as the owner. */
  detail?: string;
  id: string;
  /** Tokens this item may use. */
  limit: number;
  name: string;
  /** Tokens used so far. */
  value: number;
}

export interface TokenBudgetProps {
  /**
   * Share of a limit, from 0 to 1, that turns amounts amber.
   * @default 0.8
   */
  alertAt?: number;
  /** Tokens for the whole period. */
  budget: number;
  className?: string;
  /** One row per item, in the order shown. A new set of IDs crossfades the rows. */
  items: readonly TokenBudgetItem[];
  /** Translated text. Amounts arrive formatted. */
  labels: {
    /** Names the alert slider, e.g. "Alert at". */
    alert: string;
    /** Follows the used total, e.g. "of 50M tokens". */
    budget: (budget: string) => string;
    /** Replaces the percentage of an item past its limit. */
    over: string;
    /** Describes `projected`. `over` is null when it fits the budget. */
    pace?: (projected: string, over: null | string) => string;
    /** Counts the items past the alert and past their limit. */
    status: (counts: { over: number; past: number }) => string;
    /** Names the total for screen readers. */
    total: string;
    /** Wraps the rolling percentage, e.g. "76% used". */
    used: (percent: React.ReactNode) => React.ReactNode;
  };
  /** Called with the new share. Leave it out to hide the slider. */
  onAlertAtChange?: (alertAt: number) => void;
  /** Tokens expected by the end of the period at the current pace. */
  projected?: number;
}

const ALERT_MIN = 50;
const ALERT_MAX = 95;
const ALERT_STEP = 5;

// The first item is solid and later ones fade, so the bar and dots stay one hue.
const shade = (index: number, count: number) =>
  `color-mix(in oklab, var(--primary) ${Math.round(
    100 - (count > 1 ? (index / (count - 1)) * 70 : 0),
  )}%, transparent)`;

/**
 * A token budget shared by several agents, teams or features: the total against
 * the budget, a meter per item and a slider for the alert. Place it in a
 * `CardContent`.
 *
 * @example
 * <TokenBudget budget={50_000_000} items={agents} labels={labels} onAlertAtChange={setAlertAt} alertAt={alertAt} />
 */
export const TokenBudget = ({
  alertAt = 0.8,
  budget,
  className,
  items,
  labels,
  onAlertAtChange,
  projected,
}: TokenBudgetProps) => {
  const alertId = React.useId();
  const { compact, locale, percent } = useFormats();
  const rows = items.filter(item => isUsable(item.value, item.limit));
  const total = rows.reduce((sum, item) => sum + item.value, 0);
  if (!isUsable(total, budget)) return null;

  const tone = toneOf(total, budget, alertAt);
  const tones = rows.map(item => toneOf(item.value, item.limit, alertAt));
  const over = tones.filter(item => item === "over").length;
  const status = labels.status({
    over,
    past: over + tones.filter(item => item === "alert").length,
  });
  const excess = projected === undefined ? 0 : projected - budget;

  return (
    <div
      className={cn(
        "@container/budget flex min-w-0 flex-col gap-4 text-sm",
        className,
      )}
      data-slot="token-budget"
    >
      <div className="flex flex-col gap-2.5">
        <div
          aria-hidden
          className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1"
        >
          <span className="flex flex-wrap items-baseline gap-x-1.5">
            <SlidingNumber
              className="text-2xl font-semibold tracking-tight"
              formatter={compact}
              value={total}
            />
            <span className="text-muted-foreground">
              {labels.budget(compact.format(budget))}
            </span>
          </span>
          <span
            className={cn(
              "text-muted-foreground font-medium transition-colors duration-150 motion-reduce:transition-none",
              tone === "alert" && FEEDBACK_TONE_TEXT.warning,
              tone === "over" && FEEDBACK_TONE_TEXT.destructive,
            )}
          >
            {labels.used(
              <SlidingNumber formatter={percent} value={total / budget} />,
            )}
          </span>
        </div>
        <div
          {...meterProps(
            labels.total,
            total,
            budget,
            `${compact.format(total)} / ${compact.format(budget)}, ${percent.format(total / budget)}`,
          )}
        >
          <StackedBar
            marker={alertAt}
            markerClassName="bg-chart-2"
            max={budget}
            // Keyed by position, so regrouped rows reshape the same segments.
            parts={rows.map((item, index) => ({
              color: shade(index, rows.length),
              id: String(index),
              value: item.value,
            }))}
          />
        </div>
        {projected !== undefined && labels.pace && (
          <p
            className={cn(
              "text-muted-foreground leading-relaxed text-pretty",
              excess > 0 && FEEDBACK_TONE_TEXT.warning,
            )}
          >
            {labels.pace(
              compact.format(projected),
              excess > 0 ? compact.format(excess) : null,
            )}
          </p>
        )}
      </div>

      <SwapList
        className="grid grid-cols-[auto_minmax(0,1fr)_minmax(3.25rem,auto)] gap-x-2.5 gap-y-3.5"
        swapKey={rows.map(item => item.id).join("|")}
      >
        {rows.map((item, index) => {
          const share = percent.format(item.value / item.limit);

          return (
            <li
              className="col-span-3 grid grid-cols-subgrid items-center"
              key={item.id}
            >
              <span
                aria-hidden
                className="size-2 rounded-full"
                style={{ backgroundColor: shade(index, rows.length) }}
              />
              <div className="flex min-w-0 flex-col gap-2">
                <div
                  aria-hidden
                  className="flex flex-wrap items-baseline gap-x-1"
                >
                  <span className="w-full min-w-0 font-medium @sm/budget:w-auto">
                    {item.name}
                    {item.detail && (
                      <span className="text-muted-foreground hidden @sm/budget:inline">
                        ,
                      </span>
                    )}
                  </span>
                  {item.detail && (
                    <span className="text-muted-foreground min-w-0">
                      {item.detail}
                    </span>
                  )}
                  <span
                    className="text-muted-foreground ms-auto inline-flex items-center gap-1 text-xs whitespace-nowrap tabular-nums"
                    dir="ltr"
                  >
                    <SlidingNumber formatter={compact} value={item.value} />
                    <span>/ {compact.format(item.limit)}</span>
                  </span>
                </div>
                <div
                  {...meterProps(
                    item.detail ? `${item.name}, ${item.detail}` : item.name,
                    item.value,
                    item.limit,
                    `${compact.format(item.value)} / ${compact.format(item.limit)}, ${share}`,
                  )}
                >
                  <StackedBar
                    className="h-1"
                    marker={alertAt}
                    markerClassName="bg-foreground/40"
                    max={item.limit}
                    parts={[
                      {
                        color: TONE_COLOR[tones[index]],
                        id: "value",
                        value: item.value,
                      },
                    ]}
                  />
                </div>
              </div>
              <Badge
                aria-hidden
                className="w-full"
                dot={false}
                size="md"
                variant={TONE_BADGE[tones[index]]}
              >
                <ValueSwap
                  swapKey={tones[index] === "over" ? "over" : "percent"}
                >
                  {tones[index] === "over" ? (
                    labels.over
                  ) : (
                    <SlidingNumber
                      formatter={percent}
                      value={item.value / item.limit}
                    />
                  )}
                </ValueSwap>
              </Badge>
            </li>
          );
        })}
      </SwapList>

      {onAlertAtChange && (
        <div className="bg-muted/60 flex flex-col gap-3 rounded-lg px-3 pt-2.5 pb-4">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span className="flex items-center gap-1.5 font-medium">
              <BellIcon
                aria-hidden
                className="text-muted-foreground size-4 shrink-0"
                weight="duotone"
              />
              <span id={alertId}>{labels.alert}</span>
              <span aria-hidden>
                <SlidingNumber formatter={percent} value={alertAt} />
              </span>
            </span>
            <span aria-hidden className="text-muted-foreground">
              <ValueSwap swapKey={status}>{status}</ValueSwap>
            </span>
            <span className="sr-only" role="status">
              {status}
            </span>
          </div>
          <Slider
            aria-labelledby={alertId}
            format={{ style: "unit", unit: "percent" }}
            locale={locale}
            max={ALERT_MAX}
            min={ALERT_MIN}
            onValueChange={next => {
              onAlertAtChange(
                (typeof next === "number" ? next : next[0]) / 100,
              );
            }}
            step={ALERT_STEP}
            value={Math.round(alertAt * 100)}
          />
        </div>
      )}
    </div>
  );
};
