/**
 * How the moderation team keeps up. Only counts and durations leave here:
 * never a report, its target, its text or who sent it.
 */
import { sql } from "drizzle-orm";

import { core_moderation_reports } from "@/database/moderation";

import type { AnalyticsReportBuilder } from "./context";

import { countableReportsCondition } from "../access";
import { ANALYTICS_BINS } from "../contract";
import {
  cutoffInstant,
  isCurrent,
  readAnalyticsRows,
  untilCutoff,
  withinPlan,
} from "./context";
import {
  bucketSeries,
  knownValue,
  medianValue,
  nowKpi,
  periodKpi,
  recordedSum,
  reportChart,
} from "./values";

/** Upper edges in days of every age band but the last. */
const AGE_EDGES = [1, 3, 7, 30];

export const buildModerationReport: AnalyticsReportBuilder = async context => {
  const { access, c, plan } = context;
  const { condition, restricted } = await countableReportsCondition(
    c,
    access.viewer,
  );
  // The condition names the table, so it is never aliased.
  const reports = sql`${core_moderation_reports}`;
  const allowed = condition ?? sql`true`;
  const { createdAt, id, status } = core_moderation_reports;
  const cutoff = cutoffInstant(plan);
  const bands = [
    ...AGE_EDGES.map((edge, index) =>
      index === 0
        ? sql`age < ${sql.raw(String(edge))}`
        : sql`age >= ${sql.raw(String(AGE_EDGES[index - 1]))} and age < ${sql.raw(String(edge))}`,
    ),
    sql`age >= ${sql.raw(String(AGE_EDGES.at(-1)))}`,
  ];

  const [flow, medians, [backlog]] = await Promise.all([
    readAnalyticsRows<{ day: string; kind: string; total: number }>(
      c,
      "report-flow",
      sql`select 'opened' as kind, to_char(${createdAt}::date, 'YYYY-MM-DD') as day, count(*)::int as total from ${reports} where ${withinPlan(sql`${createdAt}`, plan)} and ${allowed} group by 2 union all select 'resolved', to_char(e."createdAt"::date, 'YYYY-MM-DD'), count(*)::int from core_moderation_report_events e join ${reports} on ${id} = e."reportId" where e.type = 'resolved' and ${withinPlan(sql`e."createdAt"`, plan)} and ${allowed} group by 2`,
    ),
    readAnalyticsRows<{
      current: boolean;
      median: null | number;
      reports: number;
    }>(
      c,
      "report-resolution",
      sql`select ${isCurrent(sql`"resolvedAt"::date`, plan)} as current, (percentile_cont(0.5) within group (order by greatest(0, extract(epoch from "resolvedAt" - "openedAt"))::float8))::float8 as median, count(*)::int as reports from (select ${createdAt} as "openedAt", min(e."createdAt") as "resolvedAt" from core_moderation_report_events e join ${reports} on ${id} = e."reportId" where e.type = 'resolved' and ${withinPlan(sql`e."createdAt"`, plan)} and ${allowed} and not exists (select 1 from core_moderation_report_events earlier where earlier."reportId" = e."reportId" and earlier.type = 'resolved' and (earlier."createdAt", earlier.id) < (e."createdAt", e.id)) group by ${id}) first_resolutions group by 1`,
    ),
    readAnalyticsRows<{ bands: string; total: number }>(
      c,
      "report-backlog",
      sql`select count(*)::int as total, json_build_array(${sql.join(
        bands.map(band => sql`count(*) filter (where ${band})`),
        sql`, `,
      )})::text as bands from (select extract(epoch from ${cutoff} - ${createdAt}) / 86400 as age from ${reports} where ${status} <> 'done' and ${untilCutoff(sql`${createdAt}`, plan)} and ${allowed}) open_reports`,
    ),
  ]);

  const dailyOf = (kind: string) =>
    recordedSum(
      new Map(
        flow
          .filter(row => row.kind === kind)
          .map(({ day, total }) => [day, total]),
      ),
    );
  const opened = dailyOf("opened");
  const resolved = dailyOf("resolved");
  const counts = backlog ? (JSON.parse(backlog.bands) as unknown[]) : [];
  const total = backlog?.total ?? 0;

  return {
    breakdowns: [],
    charts: [
      reportChart(plan, "flow", "sum", [
        bucketSeries(plan, "reports_opened", opened),
        bucketSeries(plan, "reports_resolved", resolved),
      ]),
    ],
    cohorts: null,
    collected: [],
    distributions: [
      {
        bins: ANALYTICS_BINS.report_age.map((bin, index) => ({
          count: Number(counts[index] ?? 0),
          id: bin,
        })),
        id: "report_age",
        metric: "report_age",
        scope: "now",
        total,
      },
    ],
    kpis: [
      periodKpi(plan, "reports_opened", opened),
      periodKpi(plan, "reports_resolved", resolved),
      nowKpi("reports_backlog", knownValue(total)),
      periodKpi(plan, "resolution_median", ({ start }) => {
        const row = medians.find(
          ({ current }) => current === (start === plan.range.start),
        );

        return medianValue(row?.median ?? null, row?.reports ?? 0);
      }),
    ],
    notices: restricted ? ["restricted_content"] : [],
  };
};
