/**
 * How raw counts become report values. Unknown is `null` with a reason; zero
 * is only ever said about days that were counted.
 */
import type {
  AnalyticsBreakdown,
  AnalyticsChart,
  AnalyticsChartId,
  AnalyticsCollected,
  AnalyticsKpi,
  AnalyticsMetricId,
  AnalyticsPolarity,
  AnalyticsReason,
  AnalyticsSeries,
  AnalyticsUnit,
  AnalyticsValue,
} from "../contract";
import type { AnalyticsCoverageInterval } from "../coverage";
import type { AnalyticsDayRange } from "../range";
import type { AnalyticsPlan } from "./plan";

import { coveredSince, coverageOf } from "../coverage";
import { listAnalyticsDays } from "../range";

const UNITS: Partial<Record<AnalyticsMetricId, AnalyticsUnit>> = {
  dau_mau: "ratio",
  first_reply_median: "seconds",
  first_reply_time: "seconds",
  report_age: "seconds",
  resolution_median: "seconds",
  retention_d1: "ratio",
  retention_d30: "ratio",
  retention_d7: "ratio",
  retention_week: "ratio",
  solved_rate: "ratio",
};

const POLARITIES: Partial<Record<AnalyticsMetricId, AnalyticsPolarity>> = {
  first_reply_median: "down",
  first_reply_time: "down",
  report_age: "down",
  reports_backlog: "down",
  reports_opened: "neutral",
  resolution_median: "down",
  unanswered_24h: "down",
  unanswered_now: "down",
};

export const analyticsMetric = (
  id: AnalyticsMetricId,
): Pick<AnalyticsKpi, "id" | "polarity" | "unit"> => ({
  id,
  polarity: POLARITIES[id] ?? "up",
  unit: UNITS[id] ?? "count",
});

export const knownValue = (value: number): AnalyticsValue => ({
  denominator: null,
  numerator: null,
  reason: null,
  value,
});

export const unknownValue = (reason: AnalyticsReason): AnalyticsValue => ({
  denominator: null,
  numerator: null,
  reason,
  value: null,
});

/** `numerator / denominator`, unknown when there is nothing to divide by. */
export const ratioValue = (
  numerator: number,
  denominator: number,
  empty: AnalyticsReason = "no_eligible",
): AnalyticsValue =>
  denominator === 0
    ? unknownValue(empty)
    : { denominator, numerator, reason: null, value: numerator / denominator };

/** A median in whole seconds; the denominator is how many it was taken of. */
export const medianValue = (
  seconds: null | number,
  counted: number,
): AnalyticsValue =>
  seconds === null || counted === 0
    ? unknownValue("no_eligible")
    : {
        denominator: counted,
        numerator: null,
        reason: null,
        value: Math.round(seconds),
      };

/** Why days of a collected series are unknown, or `null` when all are known. */
export const collectionReason = (
  intervals: readonly AnalyticsCoverageInterval[],
  series: AnalyticsCollected,
  range: AnalyticsDayRange,
): AnalyticsReason | null => {
  if (coverageOf(intervals, series, range) === "full") return null;
  const since = coveredSince(intervals, series);

  return since === null || range.start < since
    ? "before_collection"
    : "collection_gap";
};

export const sumDays = (
  counts: ReadonlyMap<string, number>,
  range: AnalyticsDayRange,
): number =>
  listAnalyticsDays(range).reduce(
    (total, day) => total + (counts.get(day) ?? 0),
    0,
  );

/** The value of a range, for a KPI, a chart bucket or a table cell. */
export type RangeValue = (range: AnalyticsDayRange) => AnalyticsValue;

/** Adds up daily counts read from the records themselves: always known. */
export const recordedSum =
  (counts: ReadonlyMap<string, number>): RangeValue =>
  range =>
    knownValue(sumDays(counts, range));

/** Adds up collected daily counts; one missing day makes the sum unknown. */
export const collectedSum =
  (
    counts: ReadonlyMap<string, number>,
    intervals: readonly AnalyticsCoverageInterval[],
    series: AnalyticsCollected,
  ): RangeValue =>
  range => {
    const reason = collectionReason(intervals, series, range);

    return reason ? unknownValue(reason) : knownValue(sumDays(counts, range));
  };

export const periodKpi = (
  plan: Pick<AnalyticsPlan, "previous" | "range">,
  id: AnalyticsMetricId,
  valueOf: RangeValue,
): AnalyticsKpi => ({
  ...analyticsMetric(id),
  current: valueOf(plan.range),
  previous: plan.previous && valueOf(plan.previous),
  scope: "period",
});

export const nowKpi = (
  id: AnalyticsMetricId,
  current: AnalyticsValue,
): AnalyticsKpi => ({
  ...analyticsMetric(id),
  current,
  previous: null,
  scope: "now",
});

export const bucketSeries = (
  plan: Pick<AnalyticsPlan, "buckets" | "previousBuckets">,
  id: AnalyticsMetricId,
  valueOf: RangeValue,
  source: null | string = null,
): AnalyticsSeries => ({
  ...analyticsMetric(id),
  points: plan.buckets.map(bucket => valueOf(bucket)),
  previous: plan.previousBuckets?.map(bucket => valueOf(bucket)) ?? null,
  source,
});

export const reportChart = (
  plan: Pick<AnalyticsPlan, "buckets" | "overlay" | "previousBuckets">,
  id: AnalyticsChartId,
  sampling: AnalyticsChart["sampling"],
  series: AnalyticsSeries[],
): AnalyticsChart => ({
  buckets: plan.buckets,
  id,
  overlay: plan.overlay,
  previousBuckets: plan.previousBuckets,
  sampling,
  series,
});

type BreakdownRow = AnalyticsBreakdown["rows"][number];

/** Sorts rows by one column, unknown values last whichever way it goes. */
export const sortBreakdownRows = (
  rows: readonly BreakdownRow[],
  sort: AnalyticsMetricId,
  order: "asc" | "desc",
): BreakdownRow[] => {
  const valueOf = (row: BreakdownRow) => row.cells[sort]?.current.value ?? null;

  return [...rows].sort((a, b) => {
    const [left, right] = [valueOf(a), valueOf(b)];
    if (left === null || right === null) {
      return Number(left === null) - Number(right === null);
    }

    return order === "asc" ? left - right : right - left;
  });
};
