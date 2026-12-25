import type {
  AnalyticsChart,
  AnalyticsSeries,
  AnalyticsValue,
} from "@vitnode/api/lib/analytics/contract";
import type { AnalyticsBucket } from "@vitnode/api/lib/analytics/range";

/** Unique within a chart: a chart split by source repeats the metric. */
export const analyticsSeriesKey = ({
  id,
  source,
}: Pick<AnalyticsSeries, "id" | "source">): string =>
  source ? `${id}:${source}` : id;

export interface AnalyticsChartRow {
  bucket: AnalyticsBucket;
  /** The first day of the bucket; the x position. */
  key: string;
  previousBucket: AnalyticsBucket | null;
  values: Partial<Record<string, AnalyticsRowValues>>;
}

interface AnalyticsRowValues {
  current: AnalyticsValue;
  previous: AnalyticsValue | null;
}

/** What one series says in one bucket. */
export const analyticsRowValues = (
  row: AnalyticsChartRow,
  seriesKey: string,
): AnalyticsRowValues =>
  row.values[seriesKey] ?? { current: EMPTY_VALUE, previous: null };

/** A chart turned from series into one row per bucket: the tooltip and the table read it. */
export const analyticsChartRows = (
  chart: AnalyticsChart,
): AnalyticsChartRow[] =>
  chart.buckets.map((bucket, index) => ({
    bucket,
    key: bucket.start,
    previousBucket: chart.previousBuckets?.[index] ?? null,
    values: Object.fromEntries(
      chart.series.map(series => [
        analyticsSeriesKey(series),
        {
          current: series.points[index] ?? EMPTY_VALUE,
          previous: series.previous?.[index] ?? null,
        },
      ]),
    ),
  }));

export const EMPTY_VALUE: AnalyticsValue = {
  denominator: null,
  numerator: null,
  reason: "no_eligible",
  value: null,
};

export interface AnalyticsPoint {
  /** Drawn as a dot: a cut-off bucket, or a value with a gap on both sides. */
  isMarked: boolean;
  key: string;
  row: AnalyticsChartRow;
  seriesKey: string;
  value: null | number;
}

/** One line of the chart. `null` values break the line. */
export const analyticsPoints = (
  rows: AnalyticsChartRow[],
  seriesKey: string,
  period: "current" | "previous" = "current",
): AnalyticsPoint[] => {
  const values = rows.map(
    row => row.values[seriesKey]?.[period]?.value ?? null,
  );

  return rows.map((row, index) => {
    const value = values[index] ?? null;
    const isAlone =
      (values[index - 1] ?? null) === null &&
      (values[index + 1] ?? null) === null;

    return {
      isMarked:
        value !== null &&
        (isAlone || (period === "current" && row.bucket.partial)),
      key: row.key,
      row,
      seriesKey,
      value,
    };
  });
};

/** What a chart can say about itself before drawing: nothing known, or nothing but zeros. */
export const analyticsChartState = (
  series: AnalyticsSeries[],
): "empty" | "ready" | "unknown" => {
  const values = series.flatMap(({ points }) =>
    points.flatMap(({ value }) => (value === null ? [] : [value])),
  );
  if (values.length === 0) return "unknown";

  return values.every(value => value === 0) ? "empty" : "ready";
};

/** The reason most of a chart's missing values share. */
export const analyticsMissingReason = (series: AnalyticsSeries[]) => {
  const counts = new Map<string, number>();
  for (const { points } of series) {
    for (const { reason } of points) {
      if (reason) counts.set(reason, (counts.get(reason) ?? 0) + 1);
    }
  }
  const [top] = [...counts].sort(([, a], [, b]) => b - a);

  return (top?.[0] ?? null) as AnalyticsValue["reason"];
};

/** The period before of stacked series as one line: their sum, where all are known. */
export const previousTotals = (
  rows: AnalyticsChartRow[],
  seriesKeys: string[],
): AnalyticsPoint[] =>
  rows.map(row => {
    const values = seriesKeys.map(
      key => row.values[key]?.previous?.value ?? null,
    );

    return {
      isMarked: false,
      key: row.key,
      row,
      seriesKey: "previous",
      value: values.includes(null)
        ? null
        : values.reduce<number>((sum, value) => sum + (value ?? 0), 0),
    };
  });

/**
 * Which x labels to draw so that none touch: every n-th, counted back from the
 * last one, which names the end of the range.
 */
export const chartLabelIndexes = (
  widths: number[],
  available: number,
  gap = 24,
): number[] => {
  if (widths.length === 0) return [];
  const widest = Math.max(...widths) + gap;
  const step = Math.max(1, Math.ceil((widest * widths.length) / available));
  const indexes: number[] = [];
  for (let index = widths.length - 1; index >= 0; index -= step) {
    indexes.unshift(index);
  }

  return indexes;
};

/** A y-axis from zero to a round number above `max`, in about four steps. */
export const chartAxis = (
  max: number,
  isWhole = true,
): { max: number; ticks: number[] } => {
  if (!(max > 0)) return { max: 1, ticks: [0, 1] };
  const rough = max / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const candidate =
    ([1, 2, 2.5, 5, 10].find(factor => factor * power >= rough) ?? 10) * power;
  const step = isWhole ? Math.max(1, Math.ceil(candidate)) : candidate;
  const steps = Math.ceil(max / step - 1e-9);

  return {
    max: step * steps,
    ticks: Array.from({ length: steps + 1 }, (_, index) =>
      Number((index * step).toPrecision(12)),
    ),
  };
};
