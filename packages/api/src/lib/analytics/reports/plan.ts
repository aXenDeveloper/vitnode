/**
 * What one report covers, worked out before anything is read: the range, the
 * period before it, the chart buckets and the one instant nothing may pass.
 */
import type { z } from "@hono/zod-openapi";

import type {
  AnalyticsMetricId,
  AnalyticsPluginReport,
  AnalyticsQueryIssue,
  AnalyticsReportId,
  zodAnalyticsQuery,
} from "../contract";
import type {
  AnalyticsBucket,
  AnalyticsDayRange,
  AnalyticsGrain,
  AnalyticsRange,
} from "../range";

import {
  ANALYTICS_PAGED_BREAKDOWN,
  ANALYTICS_REPORT_FILTERS,
} from "../contract";
import {
  alignedPrecedingBuckets,
  analyticsBuckets,
  analyticsDayOf,
  autoAnalyticsGrain,
  precedingAnalyticsRange,
  resolveAnalyticsRange,
} from "../range";

/** A report left open longer than this is refreshed before it is continued. */
const CUTOFF_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export interface AnalyticsPlan {
  buckets: AnalyticsBucket[];
  compare: boolean;
  /** Nothing after this instant counts. */
  cutoff: Date;
  grain: AnalyticsGrain;
  grainMode: "auto" | "manual";
  order: "asc" | "desc";
  overlay: "aligned" | "misaligned" | "off";
  previous: AnalyticsDayRange | null;
  /** Only when `overlay` is `aligned`. */
  previousBuckets: AnalyticsBucket[] | null;
  range: AnalyticsRange;
  report: AnalyticsReportId;
  section: null | string;
  /** Column of the report's paged breakdown, or `null` when it has none. */
  sort: AnalyticsMetricId | null;
  /** The UTC day of `cutoff`; it is not over yet. */
  today: string;
  type: null | string;
}

/** Whether a cutoff a client sent back can still be used. */
export const isUsableCutoff = (cutoff: Date, now: Date): boolean =>
  cutoff <= now && now.getTime() - cutoff.getTime() <= CUTOFF_MAX_AGE_MS;

/**
 * The plan of a validated query. A filter or a sort the report does not have
 * is refused, never dropped: the numbers would be wider than what was asked.
 */
export const planAnalyticsReport = (
  report: AnalyticsReportId,
  query: z.output<typeof zodAnalyticsQuery>,
  cutoff: Date,
  plugin?: AnalyticsPluginReport,
): { issue: AnalyticsQueryIssue } | { plan: AnalyticsPlan } => {
  const filters = plugin?.filters ?? ANALYTICS_REPORT_FILTERS[report];
  if ((query.type && !filters.type) || (query.section && !filters.section)) {
    return { issue: "invalid_filter" };
  }
  const paged = plugin?.filters ?? ANALYTICS_PAGED_BREAKDOWN[report];
  if (query.sort && !paged?.sorts.includes(query.sort)) {
    return { issue: "invalid_sort" };
  }

  const today = analyticsDayOf(cutoff);
  const resolved = resolveAnalyticsRange({
    from: query.from,
    range: query.range,
    to: query.to,
    today,
  });
  if ("issue" in resolved) return resolved;

  const { range } = resolved;
  const compare = query.compare === "previous" && !range.provisional;
  const grain =
    query.grain === "auto" ? autoAnalyticsGrain(range.days) : query.grain;
  const previousBuckets = compare
    ? alignedPrecedingBuckets(range, grain)
    : null;

  return {
    plan: {
      buckets: analyticsBuckets(range, grain),
      compare,
      cutoff,
      grain,
      grainMode: query.grain === "auto" ? "auto" : "manual",
      order: query.order,
      overlay: !compare ? "off" : previousBuckets ? "aligned" : "misaligned",
      previous: compare ? precedingAnalyticsRange(range) : null,
      previousBuckets,
      range,
      report,
      section: query.section ?? null,
      sort: query.sort ?? paged?.sorts[0] ?? null,
      today,
      type: query.type ?? null,
    },
  };
};
