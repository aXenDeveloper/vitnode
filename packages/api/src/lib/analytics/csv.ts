/**
 * A report as tidy CSV: one number per line, whatever panel it comes from.
 *
 * UTF-8 with a byte order mark, because Excel reads Polish letters wrong
 * without one; CRLF line ends and quoting follow RFC 4180. Column names are
 * English and never translated. An unknown number is an empty cell with the
 * cause in `reason`.
 */
import type {
  AnalyticsBreakdown,
  AnalyticsMetricId,
  AnalyticsReport,
  AnalyticsValue,
} from "./contract";
import type { AnalyticsDayRange } from "./range";

export const ANALYTICS_CSV_COLUMNS = [
  "report",
  "section",
  "panel",
  "dimension",
  "dimension_key",
  "dimension_label",
  "source",
  "url",
  "published_at",
  "period_start",
  "period_end",
  "partial",
  "scope",
  "aggregation",
  "metric_id",
  "unit",
  "value",
  "numerator",
  "denominator",
  "reason",
  "previous_period_start",
  "previous_period_end",
  "previous_value",
  "previous_numerator",
  "previous_denominator",
  "previous_reason",
] as const;

type Column = (typeof ANALYTICS_CSV_COLUMNS)[number];
type Cell = boolean | null | number | string | undefined;

export type AnalyticsCsvRow = Partial<Record<Column, Cell>>;

const BYTE_ORDER_MARK = "\uFEFF";
const LINE_END = "\r\n";

/**
 * Text a spreadsheet would run: `=`, `+`, `-`, `@` or their full-width forms,
 * also behind white space or invisible characters, or a leading tab or line end.
 */
const FORMULA_START =
  /^(?:[\t\r\n]|[\s\p{Cc}\p{Cf}]*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20])/u;

/** Numbers stay numbers, negative ones too; text is shown, never evaluated. */
export const analyticsCsvCell = (value: Cell): string => {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "";
  }
  if (typeof value === "boolean") return value ? "true" : "false";
  const text = FORMULA_START.test(value) ? `'${value}` : value;

  return /[",\r\n']/.test(text) || text !== text.trim()
    ? `"${text.replaceAll('"', '""')}"`
    : text;
};

export const analyticsCsvHeader = (): string =>
  `${BYTE_ORDER_MARK}${ANALYTICS_CSV_COLUMNS.join(",")}${LINE_END}`;

export const analyticsCsvLines = (rows: readonly AnalyticsCsvRow[]): string =>
  rows
    .map(
      row =>
        `${ANALYTICS_CSV_COLUMNS.map(column => analyticsCsvCell(row[column])).join(",")}${LINE_END}`,
    )
    .join("");

export const analyticsCsvFilename = ({
  range,
  report,
}: Pick<AnalyticsReport, "range" | "report">): string =>
  `vitnode-analytics-${report}-${range.start}_${range.end}.csv`;

const valueCells = (
  current: AnalyticsValue | undefined,
  previous: AnalyticsValue | null | undefined,
  previousPeriod: AnalyticsDayRange | null | undefined,
): AnalyticsCsvRow => ({
  denominator: current?.denominator,
  numerator: current?.numerator,
  reason: current ? current.reason : "not_applicable",
  value: current?.value,
  ...(previous && previousPeriod
    ? {
        previous_denominator: previous.denominator,
        previous_numerator: previous.numerator,
        previous_period_end: previousPeriod.end,
        previous_period_start: previousPeriod.start,
        previous_reason: previous.reason,
        previous_value: previous.value,
      }
    : {}),
});

type ReportPeriod = Pick<AnalyticsReport, "previousRange" | "range" | "report">;

/** One line per row and column; a column a row does not have says so. */
export const analyticsBreakdownCsvRows = (
  { previousRange, range, report }: ReportPeriod,
  { columns, id, rows }: Pick<AnalyticsBreakdown, "columns" | "id" | "rows">,
): AnalyticsCsvRow[] =>
  rows.flatMap(row =>
    columns.map(({ id: metric, unit }) => ({
      dimension: { items: "item", sections: "section", types: "type" }[id],
      dimension_key: row.key,
      dimension_label: row.label,
      metric_id: metric,
      panel: id,
      period_end: range.end,
      period_start: range.start,
      partial: range.provisional,
      published_at: row.publishedAt,
      report,
      scope: "period",
      section: "breakdown",
      source: row.source,
      unit,
      url: row.href,
      ...valueCells(
        row.cells[metric]?.current,
        row.cells[metric]?.previous,
        previousRange,
      ),
    })),
  );

const infoRows = (
  report: AnalyticsReport,
  lines: number,
): AnalyticsCsvRow[] => {
  const { coverage, cutoff, filters, notices, previousRange, range, status } =
    report;
  const info = (
    dimension: string,
    key: Cell,
    row: AnalyticsCsvRow = {},
  ): AnalyticsCsvRow => ({
    dimension,
    dimension_key: key,
    report: report.report,
    section: "info",
    ...row,
  });

  return [
    info("time_zone", "UTC"),
    info("cutoff", cutoff),
    info("refreshed_at", status.refreshedAt),
    info("refresh_state", status.state),
    info("range", range.preset ?? "custom", {
      partial: range.provisional,
      period_end: range.end,
      period_start: range.start,
    }),
    info("provisional", range.provisional),
    ...(previousRange
      ? [
          info("previous_range", null, {
            period_end: previousRange.end,
            period_start: previousRange.start,
          }),
        ]
      : []),
    info("filter_grain", filters.grain),
    ...(filters.type ? [info("filter_type", filters.type)] : []),
    ...(filters.section ? [info("filter_section", filters.section)] : []),
    ...coverage.map(({ current, id, previous, since }) =>
      info("coverage", id, {
        period_start: since,
        previous_reason: previous,
        reason: current,
      }),
    ),
    ...notices.map(notice => info("notice", notice)),
    info("lines", null, { unit: "count", value: lines }),
  ];
};

/**
 * Every line of a report but those of the breakdown `streamed` separately.
 * `later` is how many lines that one adds, so the `lines` entry at the top
 * tells a reader whether the file is whole.
 */
export const analyticsReportCsvRows = (
  report: AnalyticsReport,
  {
    later,
    streamed,
  }: { later: number; streamed: AnalyticsBreakdown["id"] | null },
): AnalyticsCsvRow[] => {
  const { previousRange, range } = report;
  const base = { report: report.report };
  const period = { period_end: range.end, period_start: range.start };
  const metricCells = (metric: { id: AnalyticsMetricId; unit: string }) => ({
    metric_id: metric.id,
    unit: metric.unit,
  });

  const rows: AnalyticsCsvRow[] = [
    ...report.kpis.map(kpi => ({
      ...base,
      ...(kpi.scope === "period" ? period : {}),
      ...metricCells(kpi),
      partial: range.provisional,
      scope: kpi.scope,
      section: "summary",
      ...valueCells(kpi.current, kpi.previous, previousRange),
    })),
    ...report.charts.flatMap(chart =>
      chart.series.flatMap(series =>
        chart.buckets.map((bucket, index) => ({
          ...base,
          ...metricCells(series),
          aggregation: chart.sampling,
          dimension: series.source ? "type" : null,
          dimension_key: series.source,
          panel: chart.id,
          partial: bucket.partial || range.provisional,
          period_end: bucket.end,
          period_start: bucket.start,
          scope: "period",
          section: "chart",
          source: series.source,
          ...valueCells(
            series.points[index],
            series.previous?.[index],
            chart.previousBuckets?.[index],
          ),
        })),
      ),
    ),
    ...report.distributions.flatMap(({ bins, id, metric, scope }) =>
      bins.map(bin => ({
        ...base,
        ...(scope === "period" ? period : {}),
        dimension: "bin",
        dimension_key: bin.id,
        metric_id: metric,
        panel: id,
        partial: range.provisional,
        scope,
        section: "distribution",
        unit: "count",
        value: bin.count,
      })),
    ),
    ...(report.cohorts?.rows ?? []).flatMap(
      ({ cells, end, partial, size, start }) => {
        const cohort = {
          ...base,
          panel: "cohorts",
          partial,
          period_end: end,
          period_start: start,
          scope: "period",
          section: "cohort",
        };

        return [
          {
            ...cohort,
            dimension: "cohort_size",
            metric_id: "registrations",
            unit: "count",
            value: size,
          },
          ...cells.map((cell, week) => ({
            ...cohort,
            dimension: "week_after_signup",
            dimension_key: `W${week}`,
            metric_id: "retention_week",
            unit: "ratio",
            ...valueCells(cell, null, null),
          })),
        ];
      },
    ),
    ...report.breakdowns
      .filter(({ id }) => id !== streamed)
      .flatMap(breakdown => analyticsBreakdownCsvRows(report, breakdown)),
  ];

  const info = infoRows(report, 0);

  return [...infoRows(report, info.length + rows.length + later), ...rows];
};
