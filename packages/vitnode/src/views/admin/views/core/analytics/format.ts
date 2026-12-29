import type {
  AnalyticsUnit,
  AnalyticsValue,
} from "@vitnode/api/lib/analytics/contract";
import type {
  AnalyticsBucket,
  AnalyticsDayRange,
  AnalyticsGrain,
} from "@vitnode/api/lib/analytics/range";

import React from "react";
import { useLocale, useTranslations } from "use-intl";

import type { AnalyticsChange } from "./compare";

import { durationParts } from "./duration";

const asDate = (day: string) => new Date(`${day}T00:00:00.000Z`);

/** `Intl` puts thin spaces around a range's dash; they render as gaps in our font. */
const plainSpaces = (text: string) => text.replace(/[\u2009\u202f]/g, " ");

/** `Intl` signs with a hyphen, which is shorter than the plus beside it. */
const trueMinus = (text: string) => text.replace("-", "\u2212");

/** Formats every number and date of a report in the reader's language, in UTC. */
export const createAnalyticsFormat = (locale: string) => {
  const number = (options?: Intl.NumberFormatOptions) =>
    new Intl.NumberFormat(locale, options);
  const date = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { timeZone: "UTC", ...options });

  const count = number({ maximumFractionDigits: 0 });
  const signedCount = number({
    maximumFractionDigits: 0,
    signDisplay: "exceptZero",
  });
  const compact = number({ maximumFractionDigits: 1, notation: "compact" });
  const percent = number({
    maximumFractionDigits: 1,
    minimumFractionDigits: 1,
    style: "percent",
  });
  /** Axis steps and band limits are round already. */
  const roundPercent = number({ maximumFractionDigits: 1, style: "percent" });
  const signedRoundPercent = number({
    maximumFractionDigits: 0,
    signDisplay: "exceptZero",
    style: "percent",
  });
  const signedPercent = number({
    maximumFractionDigits: 1,
    minimumFractionDigits: 1,
    signDisplay: "exceptZero",
    style: "percent",
  });
  // "100.0%" says no more than "100%", and is too wide for a cell on a phone.
  const isWhole = (ratio: number) => ratio === 0 || Math.abs(ratio) === 1;
  const share = (ratio: number) =>
    (isWhole(ratio) ? roundPercent : percent).format(ratio);
  const signedPoints = number({
    maximumFractionDigits: 1,
    minimumFractionDigits: 1,
    signDisplay: "exceptZero",
  });
  const day = date({ day: "numeric", month: "short" });
  const dayYear = date({ day: "numeric", month: "short", year: "numeric" });
  const dayLong = date({
    day: "numeric",
    month: "short",
    weekday: "short",
    year: "numeric",
  });
  const month = date({ month: "short", year: "numeric" });
  // ICU versions join dates and times differently on the server and in browsers.
  const time = date({
    hour: "2-digit",
    hourCycle: "h23",
    minute: "2-digit",
  });

  const duration = (seconds: number) =>
    durationParts(seconds)
      .map(([unit, value]) =>
        number({ style: "unit", unit, unitDisplay: "short" }).format(value),
      )
      .join(" ");
  const value = (unit: AnalyticsUnit, amount: number) =>
    unit === "count"
      ? count.format(amount)
      : unit === "ratio"
        ? share(amount)
        : duration(amount);
  const polish = day.resolvedOptions().locale.split("-")[0] === "pl";
  const range = ({ end, start }: AnalyticsDayRange, withYear = true) => {
    const formatter = withYear ? dayYear : day;
    const from = asDate(start);
    const to = asDate(end);
    if (start === end) return formatter.format(from);
    // ICU versions disagree on numeric vs named months in Polish ranges.
    if (polish) {
      const first =
        from.getUTCFullYear() === to.getUTCFullYear() ? day : formatter;
      return `${first.format(from)}–${formatter.format(to)}`;
    }
    return plainSpaces(formatter.formatRange(from, to));
  };

  return {
    axis: (unit: AnalyticsUnit) => (amount: number) =>
      unit === "ratio"
        ? roundPercent.format(amount)
        : unit === "count"
          ? Number.isInteger(amount)
            ? compact.format(amount)
            : ""
          : duration(amount),
    /** A bucket's x-axis label. */
    bucketTick: ({ start }: AnalyticsDayRange, grain: AnalyticsGrain) =>
      grain === "month"
        ? month.format(asDate(start))
        : day.format(asDate(start)),
    /** A bucket named in full: a day with its weekday, a range, or a month. */
    bucketTitle: (
      { end, partial, start }: AnalyticsBucket,
      grain: AnalyticsGrain,
    ) =>
      start === end
        ? dayLong.format(asDate(start))
        : grain === "month" && !partial
          ? month.format(asDate(start))
          : range({ end, start }),
    /** A sign-up week in the heatmap's narrow pinned column. */
    cohort: (days: AnalyticsDayRange) => range(days, false),
    count: (amount: number) => count.format(amount),
    day: (iso: string) => dayYear.format(asDate(iso.slice(0, 10))),
    duration,
    /** `UTC` is part of the text: every other time in the AdminCP is local. */
    instant: (iso: string) => {
      const at = new Date(iso);
      return `${dayYear.format(at)}, ${time.format(at)} UTC`;
    },
    /** The formatter behind {@link value}, for a number that animates. */
    numberFormat: (unit: Exclude<AnalyticsUnit, "seconds">, amount: number) =>
      unit === "count" ? count : isWhole(amount) ? roundPercent : percent,
    percent: share,
    range: (days: AnalyticsDayRange) => range(days),
    roundPercent: (amount: number) => roundPercent.format(amount),
    signedPercent: (ratio: number) =>
      trueMinus(
        (isWhole(ratio) ? signedRoundPercent : signedPercent).format(ratio),
      ),
    /** `difference` in its unit with a sign; ratios as bare percentage points. */
    signedValue: (unit: AnalyticsUnit, difference: number) =>
      unit === "count"
        ? trueMinus(signedCount.format(difference))
        : unit === "ratio"
          ? trueMinus(signedPoints.format(difference * 100))
          : `${difference > 0 ? "+" : "−"}${duration(difference)}`,
    value,
  };
};

export type AnalyticsFormat = ReturnType<typeof createAnalyticsFormat>;

export const useAnalyticsFormat = (): AnalyticsFormat => {
  const locale = useLocale();

  return React.useMemo(() => createAnalyticsFormat(locale), [locale]);
};

/** Above 1,000%, or from fewer than 10, a percentage says less than the difference. */
const MAX_RATIO = 10;
const MIN_SHORT_BASE = 10;

/** Turns values and changes into words, for text, tables and screen readers. */
export const useAnalyticsText = () => {
  const t = useTranslations("admin.analytics");
  const format = useAnalyticsFormat();

  return React.useMemo(() => {
    const difference = (unit: AnalyticsUnit, amount: number) =>
      unit === "ratio"
        ? t("change.points", { value: format.signedValue(unit, amount) })
        : format.signedValue(unit, amount);

    return {
      /** `+12 (+8.3%)`, `+2.1 pp`, `New`, `No change` or an em dash. */
      change: (change: AnalyticsChange, unit: AnalyticsUnit): string => {
        switch (change.kind) {
          case "change":
            return change.ratio === null || Math.abs(change.ratio) > MAX_RATIO
              ? difference(unit, change.difference)
              : t("change.with_percent", {
                  difference: difference(unit, change.difference),
                  percent: format.signedPercent(change.ratio),
                });
          case "new":
            return t("change.new");
          case "none":
            return t("change.none");
          default:
            return "—";
        }
      },
      /**
       * The short form for a table: a percentage, or the plain difference where
       * a percentage would only shout, as "+700%" does about 1 becoming 8.
       */
      changeShort: (
        change: Extract<AnalyticsChange, { kind: "change" }>,
        unit: AnalyticsUnit,
        previous: AnalyticsValue,
      ): string =>
        change.ratio === null ||
        Math.abs(change.ratio) > MAX_RATIO ||
        (unit === "count" && (previous.value ?? 0) < MIN_SHORT_BASE)
          ? difference(unit, change.difference)
          : format.signedPercent(change.ratio),
      reason: (reason: AnalyticsValue["reason"]): string =>
        t(`reasons.${reason ?? "no_eligible"}`),
      value: (unit: AnalyticsUnit, { value }: AnalyticsValue): string =>
        value === null ? "—" : format.value(unit, value),
    };
  }, [format, t]);
};
