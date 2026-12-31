import { cn } from "cn";
import React from "react";
import { useLocale } from "use-intl";

import { RevealPanel } from "@/components/reveal-panel";
import { GlidingStepText } from "@/components/step-transition";

import { Badge } from "./badge";
import { FEEDBACK_TONE_TEXT } from "./feedback-tone";
import { MeterBar, type MeterSegment } from "./meter-bar";
import { SlidingNumber } from "./sliding-number";
import { countFormatter } from "./sliding-number-utils";
import { ValueSwap } from "./value-swap";

/** Severity supplied by the quota policy. */
export type UsageMeterTone = "critical" | "normal" | "warning";

/** One category of the usage, such as a feature. */
export interface UsageMeterPart {
  /** CSS color for the segment and its marker. Defaults to the meter palette. */
  color?: string;
  /** Stable key. Defaults to the label, which must then be unique. */
  id?: string;
  label: string;
  /** Amount in the same units as the meter's value. */
  value: number;
}

export interface UsageMeterProps {
  className?: string;
  /** Secondary information under the meter, such as a reset date. */
  description?: string;
  /** Formats the amounts. Defaults to grouped numbers in the app's locale. */
  formatter?: Intl.NumberFormat;
  /** Keep the label for screen readers only, when a card title already shows it. */
  hideLabel?: boolean;
  /** Resource name. Also names the meter. */
  label: string;
  /** Quota in the same units as value. Null means unlimited, zero means disabled. */
  limit: null | number;
  /** Text after the amount, such as "of 5,000 credits". Omit to show valueText. */
  limitText?: string;
  /** What the warning or critical tone means. Slides open and is announced. */
  notice?: string;
  /** Splits the bar, with a legend below. They should add up to value. */
  parts?: readonly UsageMeterPart[];
  /** The large reading for a card, or one compact row for a list of limits. */
  size?: "default" | "sm";
  /** A short state at the end of the first row, such as {@link UsageMeterStatus}. */
  status?: React.ReactNode;
  tone?: UsageMeterTone;
  /** Amount consumed, including pending reservations. May exceed the limit. */
  value: number;
  /** Full localized reading for screen readers. Shown when there is no limit. */
  valueText: string;
}

const PART_COLORS = [
  "var(--chart-1)",
  "var(--chart-3)",
  "color-mix(in oklab, var(--chart-1) 55%, white)",
  "color-mix(in oklab, var(--chart-1) 55%, black)",
  "color-mix(in oklab, var(--chart-3) 50%, transparent)",
];

const TONE_COLORS: Record<UsageMeterTone, string> = {
  critical: "var(--destructive)",
  normal: "var(--primary)",
  warning: "var(--warn)",
};

const TONE_BADGES = {
  critical: "destructive",
  normal: "secondary",
  warning: "warning",
} as const;

/**
 * The meter's state as a badge. Its color fades with `tone`, and the content
 * rolls over when `state` changes. Put a {@link SlidingNumber} inside for a
 * percentage and keep `state` the same, so only the digits move.
 * @example
 * <UsageMeterStatus state="used" tone="warning">83% used</UsageMeterStatus>
 */
export const UsageMeterStatus = ({
  children,
  state,
  tone = "normal",
}: {
  children: React.ReactNode;
  /** Names what the badge says, such as "used" or "over". */
  state: string;
  tone?: UsageMeterTone;
}) => (
  <Badge dot={false} size="md" variant={TONE_BADGES[tone]}>
    <ValueSwap swapKey={state}>
      <span className="inline-flex items-center whitespace-pre">
        {children}
      </span>
    </ValueSwap>
  </Badge>
);

/**
 * Shows how much of a quota is used, in one bar that can be split by category.
 * Only a finite, positive limit has a scale. Unlimited and disabled quotas show
 * their text without a bar. It draws no surface, so put it in a Card.
 * @example
 * <UsageMeter
 *   label="Storage"
 *   limit={20}
 *   limitText="of 20 GB"
 *   value={8}
 *   valueText="8 of 20 GB"
 * />
 */
export const UsageMeter = ({
  className,
  description,
  formatter: suppliedFormatter,
  hideLabel = false,
  label,
  limit,
  limitText,
  notice,
  parts,
  size = "default",
  status,
  tone = "normal",
  value,
  valueText,
}: UsageMeterProps) => {
  const id = React.useId();
  const locale = useLocale();
  const formatter = suppliedFormatter ?? countFormatter(locale, false);
  const bounded =
    limit !== null &&
    Number.isFinite(limit) &&
    limit > 0 &&
    Number.isFinite(value);
  const amount = bounded ? Math.max(value, 0) : 0;
  const isCompact = size === "sm";

  const items = (parts ?? []).map((part, index) => ({
    color: part.color ?? PART_COLORS[index % PART_COLORS.length],
    id: part.id ?? part.label,
    label: part.label,
    value: Number.isFinite(part.value) ? Math.max(part.value, 0) : 0,
  }));
  const segments: MeterSegment[] = items.length
    ? items
    : [{ color: TONE_COLORS[tone], id: "value", value: amount }];

  const heading = (
    <span
      className={hideLabel ? "sr-only" : "min-w-0 font-medium"}
      id={`${id}-label`}
    >
      {label}
    </span>
  );
  const reading =
    bounded && limitText ? (
      <span
        className={cn(
          "flex min-w-0 flex-wrap items-baseline",
          isCompact ? "gap-x-1" : "gap-x-1.5",
        )}
      >
        <SlidingNumber
          className={cn(
            "ease-fluid transition-colors duration-200 motion-reduce:transition-none",
            isCompact
              ? "font-medium"
              : "text-2xl leading-8 font-semibold tracking-tight",
            tone === "critical" && "text-destructive",
          )}
          formatter={formatter}
          value={amount}
        />
        <span className="text-muted-foreground">{limitText}</span>
      </span>
    ) : (
      <span
        className={cn(
          "min-w-0",
          isCompact ? "font-medium" : "text-lg leading-8 font-semibold",
          limit === 0 && "text-muted-foreground",
        )}
      >
        {valueText}
      </span>
    );

  return (
    <div
      className={cn(
        "flex w-full min-w-0 flex-col text-sm wrap-anywhere tabular-nums",
        className,
      )}
      data-slot="usage-meter"
    >
      {isCompact ? (
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <span className="flex min-w-0 flex-wrap items-center gap-2">
            {heading}
            {status}
          </span>
          {reading}
        </div>
      ) : hideLabel ? (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          {heading}
          {reading}
          {status}
        </div>
      ) : (
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            {heading}
            {status}
          </div>
          {reading}
        </div>
      )}
      <RevealPanel
        className="overflow-clip [overflow-clip-margin:4px]"
        id={`${id}-bar`}
        open={bounded}
      >
        <div className={isCompact ? "pt-2" : "pt-3"}>
          <MeterBar
            aria-describedby={description ? `${id}-description` : undefined}
            aria-labelledby={`${id}-label`}
            aria-valuemax={limit ?? undefined}
            aria-valuemin={0}
            aria-valuenow={Math.min(amount, limit ?? 0)}
            aria-valuetext={valueText}
            className={isCompact ? "h-1.5" : undefined}
            limit={limit}
            role="meter"
            segments={segments}
          />
        </div>
      </RevealPanel>
      {items.length ? (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 pt-3">
          {items.map(item => (
            <li
              className="flex min-w-0 items-center gap-2 text-xs"
              key={item.id}
            >
              <span
                aria-hidden
                className="size-2 shrink-0 rounded-full"
                style={{ backgroundColor: item.color }}
              />
              <span className="min-w-0">{item.label}</span>
              <SlidingNumber
                className="text-muted-foreground"
                formatter={formatter}
                value={item.value}
              />
            </li>
          ))}
        </ul>
      ) : null}
      <div role="status">
        <RevealPanel
          className="overflow-y-clip"
          id={`${id}-notice`}
          open={!!notice}
        >
          <div
            className={cn(
              "ease-fluid pt-3 leading-relaxed text-pretty transition-colors duration-200 motion-reduce:transition-none",
              tone === "critical"
                ? FEEDBACK_TONE_TEXT.destructive
                : tone === "warning"
                  ? FEEDBACK_TONE_TEXT.warning
                  : "text-muted-foreground",
            )}
          >
            <GlidingStepText>{notice ?? ""}</GlidingStepText>
          </div>
        </RevealPanel>
      </div>
      {description ? (
        <span
          className={cn(
            "text-muted-foreground",
            isCompact ? "pt-1.5 text-xs" : "pt-3",
          )}
          id={`${id}-description`}
        >
          {description}
        </span>
      ) : null}
    </div>
  );
};
