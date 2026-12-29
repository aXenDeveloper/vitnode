/**
 * Report dates: presets, custom ranges, the period before, and chart buckets.
 *
 * Every day is an ISO `YYYY-MM-DD` day in UTC. Ranges are inclusive on both
 * ends here and in URLs; queries turn them into half-open instants with
 * {@link analyticsInstants}. Browser-safe and free of dependencies, so route
 * validators can import it.
 */

export const ANALYTICS_PRESETS = ["7d", "30d", "90d", "365d", "today"] as const;

export type AnalyticsPreset = (typeof ANALYTICS_PRESETS)[number];

export const ANALYTICS_DEFAULT_PRESET: AnalyticsPreset = "30d";

/** The widest range one report covers. */
export const ANALYTICS_MAX_DAYS = 365;

export const ANALYTICS_GRAINS = ["day", "week", "month"] as const;

export type AnalyticsGrain = (typeof ANALYTICS_GRAINS)[number];

export interface AnalyticsDayRange {
  /** Last day, inclusive. */
  end: string;
  /** First day, inclusive. */
  start: string;
}

export interface AnalyticsRange extends AnalyticsDayRange {
  days: number;
  /** `null` for a custom range. */
  preset: AnalyticsPreset | null;
  /** The range contains the current, unfinished day. */
  provisional: boolean;
}

/** One chart bucket; `partial` when the range cuts its calendar week or month. */
export interface AnalyticsBucket extends AnalyticsDayRange {
  partial: boolean;
}

const DAY_MS = 86_400_000;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const PRESET_DAYS: Record<Exclude<AnalyticsPreset, "today">, number> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
  "365d": 365,
};
/** Older days are refused: nothing was ever published there, only typed. */
const FIRST_DAY = "2000-01-01";

const toDate = (day: string) => new Date(`${day}T00:00:00.000Z`);

export const analyticsDayOf = (date: Date): string =>
  date.toISOString().slice(0, 10);

export const isAnalyticsDay = (value: unknown): value is string =>
  typeof value === "string" &&
  DAY_PATTERN.test(value) &&
  !Number.isNaN(toDate(value).getTime()) &&
  analyticsDayOf(toDate(value)) === value;

export const isAnalyticsPreset = (value: unknown): value is AnalyticsPreset =>
  (ANALYTICS_PRESETS as readonly unknown[]).includes(value);

export const isAnalyticsGrain = (value: unknown): value is AnalyticsGrain =>
  (ANALYTICS_GRAINS as readonly unknown[]).includes(value);

export const addAnalyticsDays = (day: string, amount: number): string =>
  analyticsDayOf(new Date(toDate(day).getTime() + amount * DAY_MS));

/** Whole days from `from` to `to`; negative when `to` is earlier. */
export const analyticsDaysBetween = (from: string, to: string): number =>
  Math.round((toDate(to).getTime() - toDate(from).getTime()) / DAY_MS);

export const countAnalyticsDays = ({ end, start }: AnalyticsDayRange): number =>
  analyticsDaysBetween(start, end) + 1;

export const listAnalyticsDays = ({
  end,
  start,
}: AnalyticsDayRange): string[] =>
  Array.from(
    { length: Math.max(0, countAnalyticsDays({ end, start })) },
    (_, i) => addAnalyticsDays(start, i),
  );

/** The Monday of a day's week. */
export const analyticsWeekStart = (day: string): string =>
  addAnalyticsDays(day, -((toDate(day).getUTCDay() + 6) % 7));

/** The half-open instants `[from, to)` a range covers. */
export const analyticsInstants = ({
  end,
  start,
}: AnalyticsDayRange): { from: Date; to: Date } => ({
  from: toDate(start),
  to: toDate(addAnalyticsDays(end, 1)),
});

export type AnalyticsRangeIssue = "invalid_day" | "not_finished" | "too_wide";

/**
 * The range a query names: a preset ending yesterday, `today`, or custom
 * `from`/`to` days, both finished. Returns the reason instead of guessing when
 * a custom range is not allowed; `from` later than `to` is swapped.
 */
export const resolveAnalyticsRange = ({
  from,
  range,
  to,
  today,
}: {
  from?: unknown;
  range?: unknown;
  to?: unknown;
  today: string;
}): { issue: AnalyticsRangeIssue } | { range: AnalyticsRange } => {
  const yesterday = addAnalyticsDays(today, -1);

  if (from !== undefined || to !== undefined) {
    if (!isAnalyticsDay(from) || !isAnalyticsDay(to)) {
      return { issue: "invalid_day" };
    }
    const [start, end] = from <= to ? [from, to] : [to, from];
    if (start < FIRST_DAY) return { issue: "invalid_day" };
    if (end > yesterday) return { issue: "not_finished" };
    const days = countAnalyticsDays({ end, start });
    if (days > ANALYTICS_MAX_DAYS) return { issue: "too_wide" };

    return { range: { days, end, preset: null, provisional: false, start } };
  }

  const preset = isAnalyticsPreset(range) ? range : ANALYTICS_DEFAULT_PRESET;
  if (preset === "today") {
    return {
      range: { days: 1, end: today, preset, provisional: true, start: today },
    };
  }
  const days = PRESET_DAYS[preset];

  return {
    range: {
      days,
      end: yesterday,
      preset,
      provisional: false,
      start: addAnalyticsDays(yesterday, 1 - days),
    },
  };
};

/** The period of the same length just before. */
export const precedingAnalyticsRange = (
  range: AnalyticsDayRange,
): AnalyticsDayRange => ({
  end: addAnalyticsDays(range.start, -1),
  start: addAnalyticsDays(range.start, -countAnalyticsDays(range)),
});

/** Daily up to 45 days, weekly up to 26 weeks, monthly beyond. */
export const autoAnalyticsGrain = (days: number): AnalyticsGrain =>
  days <= 45 ? "day" : days <= 182 ? "week" : "month";

const bucketEnd = (day: string, grain: AnalyticsGrain): string => {
  if (grain === "day") return day;
  if (grain === "week") return addAnalyticsDays(analyticsWeekStart(day), 6);
  const date = toDate(day);

  return analyticsDayOf(
    new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)),
  );
};

const bucketStart = (day: string, grain: AnalyticsGrain): string =>
  grain === "day"
    ? day
    : grain === "week"
      ? analyticsWeekStart(day)
      : `${day.slice(0, 7)}-01`;

/** A range cut into calendar buckets, clipped to the range. */
export const analyticsBuckets = (
  range: AnalyticsDayRange,
  grain: AnalyticsGrain,
): AnalyticsBucket[] => {
  const buckets: AnalyticsBucket[] = [];
  for (let start = range.start; start <= range.end;) {
    const calendarEnd = bucketEnd(start, grain);
    const end = calendarEnd > range.end ? range.end : calendarEnd;
    buckets.push({
      end,
      partial: end !== calendarEnd || start !== bucketStart(start, grain),
      start,
    });
    start = addAnalyticsDays(end, 1);
  }

  return buckets;
};

/**
 * The preceding period's buckets when they line up one to one with the
 * current ones: every day, and weeks when the range is whole weeks long.
 * Otherwise `null`: totals still compare, an overlay would mislead.
 */
export const alignedPrecedingBuckets = (
  range: AnalyticsDayRange,
  grain: AnalyticsGrain,
): AnalyticsBucket[] | null => {
  if (grain === "month") return null;
  if (grain === "week" && countAnalyticsDays(range) % 7 !== 0) return null;

  return analyticsBuckets(precedingAnalyticsRange(range), grain);
};
