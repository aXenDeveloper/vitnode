/**
 * The wire shape of every Advanced Analytics report: one envelope, whatever
 * the report. The AdminCP draws it, the CSV export flattens it. Labels are ids
 * the AdminCP translates; only names people wrote (titles, section names)
 * travel as text. Browser-safe.
 */
import { z } from "@hono/zod-openapi";

import { ANALYTICS_GRAINS, ANALYTICS_PRESETS } from "./range";

export const ANALYTICS_VERSION = 1 as const;

export const ANALYTICS_REPORTS = [
  "overview",
  "members",
  "retention",
  "content",
  "moderation",
] as const;

export type CoreAnalyticsReportId = (typeof ANALYTICS_REPORTS)[number];
export type AnalyticsReportId = string;

/** Report paths are single safe URL segments, including in file names. */
export const zodAnalyticsId = z.string().regex(/^[a-z][a-z0-9_-]{0,119}$/);

export const ANALYTICS_METRICS = [
  "registrations",
  "active_members",
  "dau",
  "wau",
  "mau",
  "dau_mau",
  "contributors",
  "retention_d1",
  "retention_d7",
  "retention_d30",
  "retention_week",
  "publications",
  "roots",
  "replies",
  "views",
  "reactions",
  "reports_opened",
  "reports_resolved",
  "reports_backlog",
  "report_age",
  "resolution_median",
] as const;

export type AnalyticsMetricId = string;

export const ANALYTICS_UNITS = ["count", "ratio", "seconds"] as const;

/** `ratio` is 0-1 with its numerator and denominator. */
export type AnalyticsUnit = (typeof ANALYTICS_UNITS)[number];

/**
 * Why a value is `null`:
 *
 * - `before_collection` - the days are older than what was collected or kept;
 * - `collection_gap` - collection was off for some of the days;
 * - `immature` - the days the value looks at are not over yet;
 * - `no_eligible` - nothing to divide by or take a median of;
 * - `pending` - collected, but the daily totals are still being built.
 */
export const ANALYTICS_REASONS = [
  "before_collection",
  "collection_gap",
  "immature",
  "no_eligible",
  "pending",
] as const;

export type AnalyticsReason = (typeof ANALYTICS_REASONS)[number];

export const zodAnalyticsValue = z
  .object({
    denominator: z.number().nullable(),
    numerator: z.number().nullable(),
    /** Set exactly when `value` is `null`. */
    reason: z.enum(ANALYTICS_REASONS).nullable(),
    value: z.number().nullable(),
  })
  .refine(
    entry => (entry.value === null) === (entry.reason !== null),
    "Unknown values need a reason.",
  );

export type AnalyticsValue = z.infer<typeof zodAnalyticsValue>;

/** Which direction is good news. `neutral` is never colored. */
export const ANALYTICS_POLARITIES = ["up", "down", "neutral"] as const;

export type AnalyticsPolarity = (typeof ANALYTICS_POLARITIES)[number];

const zodMetric = z.object({
  id: zodAnalyticsId,
  polarity: z.enum(ANALYTICS_POLARITIES),
  unit: z.enum(ANALYTICS_UNITS),
});

export const zodAnalyticsKpi = zodMetric.extend({
  current: zodAnalyticsValue,
  /** `null` when comparison is off or makes no sense for the metric. */
  previous: zodAnalyticsValue.nullable(),
  /** `now` values are a live state at the cutoff, not a sum over the range. */
  scope: z.enum(["now", "period"]),
});

export type AnalyticsKpi = z.infer<typeof zodAnalyticsKpi>;

const zodDayRange = z.object({ end: z.string(), start: z.string() });

export const zodAnalyticsBucket = zodDayRange.extend({ partial: z.boolean() });

export const zodAnalyticsSeries = zodMetric.extend({
  /** One per bucket. */
  points: z.array(zodAnalyticsValue),
  /** One per bucket of `previousBuckets`, or `null` without an overlay. */
  previous: z.array(zodAnalyticsValue).nullable(),
  /** The content source the series counts, when a chart splits by source. */
  source: z.string().nullable(),
});

export type AnalyticsSeries = z.infer<typeof zodAnalyticsSeries>;

export const ANALYTICS_CHARTS = [
  "registrations",
  "active",
  "stickiness",
  "contributors",
  "publications",
  "views",
  "reactions",
  "flow",
] as const;

export type AnalyticsChartId = string;

export const zodAnalyticsChart = z.object({
  buckets: z.array(zodAnalyticsBucket),
  id: zodAnalyticsId,
  /**
   * `off` without a comparison, `misaligned` when the period before does not
   * line up bucket for bucket (its totals still compare), else `aligned`.
   */
  overlay: z.enum(["aligned", "misaligned", "off"]),
  previousBuckets: z.array(zodAnalyticsBucket).nullable(),
  /**
   * `sum` adds a bucket's days, `last` samples its last day, `distinct` counts
   * each member once per bucket, so its points do not add up to the KPI.
   */
  sampling: z.enum(["distinct", "last", "sum"]),
  series: z.array(zodAnalyticsSeries),
});

export type AnalyticsChart = z.infer<typeof zodAnalyticsChart>;

export const ANALYTICS_DISTRIBUTIONS = ["report_age"] as const;

export const ANALYTICS_BINS = {
  report_age: ["lt_1d", "lt_3d", "lt_7d", "lt_30d", "gte_30d"],
} as const;

export type AnalyticsDistributionId = string;

export const zodAnalyticsDistribution = z.object({
  bins: z.array(
    z.object({ count: z.number().int().nonnegative(), id: zodAnalyticsId }),
  ),
  id: zodAnalyticsId,
  metric: zodAnalyticsId,
  scope: z.enum(["now", "period"]),
  total: z.number(),
});

export type AnalyticsDistribution = z.infer<typeof zodAnalyticsDistribution>;

/** W0 to W8. */
export const ANALYTICS_COHORT_WEEKS = 9;

export const zodAnalyticsCohorts = z.object({
  rows: z.array(
    zodDayRange.extend({
      /** W0…W8; each value carries the active members and the cohort size. */
      cells: z.array(zodAnalyticsValue),
      /** The range starts or ends inside this week. */
      partial: z.boolean(),
      size: z.number(),
    }),
  ),
});

export type AnalyticsCohorts = z.infer<typeof zodAnalyticsCohorts>;

export const ANALYTICS_BREAKDOWNS = ["types", "sections", "items"] as const;

export type AnalyticsBreakdownId = string;

export const ANALYTICS_PAGE_SIZE = 10;

export const zodAnalyticsBreakdown = z.object({
  /** The metrics each row carries, in column order; every one is sortable. */
  columns: z.array(zodMetric),
  id: zodAnalyticsId,
  order: z.enum(["asc", "desc"]),
  page: z.number().int(),
  pageSize: z.number().int(),
  rows: z.array(
    z.object({
      /** A column that does not apply to the row (views of a type that does not count them) is missing. */
      cells: z.record(
        z.string(),
        z.object({
          current: zodAnalyticsValue,
          previous: zodAnalyticsValue.nullable(),
        }),
      ),
      /** Site path of the item or section, or `null`. */
      href: z.string().nullable(),
      /** Stable: a source key, a section key, or `{source key}:{item id}`. */
      key: z.string(),
      /** `null` for a content type: the AdminCP names it from its source. */
      label: z.string().nullable(),
      publishedAt: z.string().nullable(),
      source: z.string().nullable(),
    }),
  ),
  sort: zodAnalyticsId,
  total: z.number().int(),
});

export type AnalyticsBreakdown = z.infer<typeof zodAnalyticsBreakdown>;

/** Collected series; everything else is read from the records themselves. */
export const ANALYTICS_COLLECTED = [
  "member_activity",
  "content_views",
] as const;

export type AnalyticsCollected = (typeof ANALYTICS_COLLECTED)[number];

export const zodAnalyticsCoverage = z.object({
  /** `full`, `partial` (some days missing) or `none` for the current range. */
  current: z.enum(["full", "none", "partial"]),
  id: z.enum(ANALYTICS_COLLECTED),
  previous: z.enum(["full", "none", "partial"]).nullable(),
  /** The first fully collected day that is still kept. */
  since: z.string().nullable(),
});

export type AnalyticsCoverage = z.infer<typeof zodAnalyticsCoverage>;

export const zodAnalyticsStatus = z.object({
  /** Last time the daily totals were brought up to date (UTC). */
  refreshedAt: z.string().nullable(),
  /** `failed`: the last run failed. `stale`: none finished for a while. */
  state: z.enum(["failed", "ok", "pending", "stale"]),
});

export type AnalyticsStatus = z.infer<typeof zodAnalyticsStatus>;

/**
 * - `restricted_content`: some sections or types are left out because this
 *   admin may not see them, so totals are not site-wide.
 * - `multiple_sections`: an item can be filed in several sections; it counts
 *   in each row but once in the totals.
 */
export const ANALYTICS_NOTICES = [
  "multiple_sections",
  "restricted_content",
] as const;

export const zodAnalyticsReport = z.object({
  breakdowns: z.array(zodAnalyticsBreakdown),
  charts: z.array(zodAnalyticsChart),
  cohorts: zodAnalyticsCohorts.nullable(),
  coverage: z.array(zodAnalyticsCoverage),
  /** One instant every panel of the report was read at (UTC). Later pages and the export send it back. */
  cutoff: z.string(),
  distributions: z.array(zodAnalyticsDistribution),
  /** What the server applied, after validation. */
  filters: z.object({
    compare: z.boolean(),
    grain: z.enum(ANALYTICS_GRAINS),
    grainMode: z.enum(["auto", "manual"]),
    section: z.string().nullable(),
    type: z.string().nullable(),
  }),
  kpis: z.array(zodAnalyticsKpi),
  notices: z.array(z.enum(ANALYTICS_NOTICES)),
  previousRange: zodDayRange.nullable(),
  range: zodDayRange.extend({
    days: z.number().int(),
    preset: z.enum(ANALYTICS_PRESETS).nullable(),
    provisional: z.boolean(),
  }),
  report: zodAnalyticsId,
  /**
   * Fingerprint of the report's numbers, whatever the language and the sorting
   * of its ranked table. An export sends it back. While the range is
   * `provisional` its numbers never stand still, so it then covers only the
   * dates, filters, coverage and what the admin may see.
   */
  revision: z.string(),
  status: zodAnalyticsStatus,
  version: z.literal(ANALYTICS_VERSION),
});

export type AnalyticsReport = z.infer<typeof zodAnalyticsReport>;

export const zodAnalyticsSource = z.object({
  /** The content type id, e.g. `forum.topic`. */
  contentTypeId: z.string(),
  /** `{pluginId}:{source id}`; what the `type` filter takes. */
  key: z.string(),
  kind: z.enum(["reply", "root"]),
  pluginId: z.string(),
  /** Sections this admin may see; what the `section` filter takes. */
  sections: z.array(z.object({ key: z.string(), label: z.string() })),
});

export type AnalyticsSourceInfo = z.infer<typeof zodAnalyticsSource>;

const panelMetrics = z.array(zodAnalyticsId).min(1);
export const zodAnalyticsPanel = z.discriminatedUnion("type", [
  z.object({ type: z.literal("kpi"), metrics: panelMetrics }),
  z.object({
    type: z.literal("trend"),
    id: zodAnalyticsId,
    metrics: panelMetrics,
    sampling: z.enum(["sum", "last", "distinct"]).optional(),
  }),
  z.object({
    type: z.literal("distribution"),
    id: zodAnalyticsId,
    metric: zodAnalyticsId,
  }),
  z.object({
    type: z.literal("breakdown"),
    id: zodAnalyticsId,
    metrics: panelMetrics,
    marksWorse: z.boolean().optional(),
  }),
]);

export type AnalyticsPanelDefinition = z.infer<typeof zodAnalyticsPanel>;

export const zodAnalyticsPluginReport = z.object({
  id: zodAnalyticsId,
  namespace: z.string(),
  sourceKeys: z.array(z.string()),
  panels: z.array(zodAnalyticsPanel).min(1),
  overview: z.array(zodAnalyticsId),
  metrics: z.array(zodAnalyticsId),
  filters: z.object({
    grain: z.boolean(),
    section: z.boolean(),
    type: z.boolean(),
    sorts: z.array(zodAnalyticsId),
  }),
});
export type AnalyticsPluginReport = z.infer<typeof zodAnalyticsPluginReport>;

export const zodAnalyticsCapabilities = z.object({
  pluginReports: z.array(zodAnalyticsPluginReport),
  canExport: z.boolean(),
  /** Reports this admin may open, in menu order. */
  reports: z.array(zodAnalyticsId),
  sources: z.array(zodAnalyticsSource),
  status: zodAnalyticsStatus,
  /** The current UTC day; the newest finished day is the one before. */
  today: z.string(),
  version: z.literal(ANALYTICS_VERSION),
});

export type AnalyticsCapabilities = z.infer<typeof zodAnalyticsCapabilities>;

/** Reports whose numbers follow the `type` and `section` filters. */
export const ANALYTICS_REPORT_FILTERS: Record<
  AnalyticsReportId,
  { grain: boolean; section: boolean; type: boolean }
> = {
  content: { grain: true, section: true, type: true },
  members: { grain: true, section: false, type: false },
  moderation: { grain: true, section: false, type: false },
  overview: { grain: true, section: false, type: false },
  retention: { grain: false, section: false, type: false },
};

const KEY = z
  .string()
  .max(160)
  .regex(/^@?[\w./-]+:[\w.-]+$/);

/** The language section names and titles are read in. */
const zodLocale = z.string().max(35).optional();

export const zodAnalyticsCapabilitiesQuery = z.object({ locale: zodLocale });

/** Query of `GET /{report}`; `/breakdown` and `/export` extend it. */
export const zodAnalyticsQuery = z.object({
  compare: z.enum(["none", "previous"]).default("previous"),
  from: z.string().max(10).optional(),
  grain: z.enum(["auto", ...ANALYTICS_GRAINS]).default("auto"),
  locale: zodLocale,
  order: z.enum(["asc", "desc"]).default("desc"),
  range: z.enum(ANALYTICS_PRESETS).optional(),
  section: KEY.optional(),
  /** Column of the report's paged breakdown. */
  sort: zodAnalyticsId.optional(),
  to: z.string().max(10).optional(),
  type: KEY.optional(),
});

export type AnalyticsQuery = z.input<typeof zodAnalyticsQuery>;

/** The `cutoff` of the report being continued; the current instant without it. */
const zodCutoff = z.iso.datetime().optional();

/** Query of `GET /{report}/breakdown`. */
export const zodAnalyticsBreakdownQuery = zodAnalyticsQuery.extend({
  cutoff: zodCutoff,
  page: z.coerce.number().int().min(1).max(100_000).default(1),
});

/** Query of `GET /{report}/export`. Without `revision` it exports the current numbers. */
export const zodAnalyticsExportQuery = zodAnalyticsQuery.extend({
  cutoff: zodCutoff,
  revision: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .optional(),
});

/** Why a report request is refused with 400. */
export const ANALYTICS_QUERY_ISSUES = [
  "invalid_day",
  "invalid_filter",
  "invalid_sort",
  "not_finished",
  "too_wide",
] as const;

export type AnalyticsQueryIssue = (typeof ANALYTICS_QUERY_ISSUES)[number];

export const zodAnalyticsQueryError = z.object({
  code: z.enum(ANALYTICS_QUERY_ISSUES),
});

/** 409: the numbers changed since `revision`, or `cutoff` is over a day old. */
export const zodAnalyticsStale = z.object({ code: z.literal("stale") });

/** The breakdown of a report that is paged and sortable, and by what. */
export const ANALYTICS_PAGED_BREAKDOWN: Partial<
  Record<
    AnalyticsReportId,
    { id: AnalyticsBreakdownId; sorts: readonly AnalyticsMetricId[] }
  >
> = {
  content: { id: "items", sorts: ["views", "reactions"] },
  overview: { id: "items", sorts: ["views", "reactions"] },
};
