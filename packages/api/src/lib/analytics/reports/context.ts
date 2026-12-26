/** Everything a report builder needs, resolved once per request. */
import type { SQL } from "drizzle-orm";
import type { Context } from "hono";

import { sql } from "drizzle-orm";

import type { AnalyticsAccess, AuthorizedAnalyticsSource } from "../access";
import type {
  AnalyticsCollected,
  AnalyticsReport,
  AnalyticsReportId,
} from "../contract";
import type { AnalyticsCoverageInterval } from "../coverage";
import type { AnalyticsDayRange } from "../range";
import type { ItemRanking } from "./content-counts";
import type { AnalyticsPlan } from "./plan";

import { typedContentId } from "../access";
import { analyticsInstants } from "../range";
import { analyticsSectionKey } from "../sources";

export interface AnalyticsReportContext {
  access: AnalyticsAccess;
  c: Context;
  coverage: readonly AnalyticsCoverageInterval[];
  plan: AnalyticsPlan;
  /**
   * Set by an export, which needs every ranked item: the report then takes its
   * first page and total from that same read.
   */
  ranking?: () => Promise<ItemRanking>;
  /** Some of what the filters ask for is left out for this admin. */
  restricted: boolean;
  /** Rows per page of a plugin report. */
  sectionsPageSize: number;
  /** The authorized sources the filters keep. */
  sources: FilteredAnalyticsSource[];
}

export interface FilteredAnalyticsSource extends AuthorizedAnalyticsSource {
  /** The source's own id of the filtered section, or `null` without a filter. */
  sectionId: null | string;
}

/** What a builder returns; `buildAnalyticsReport` adds the envelope. */
export type AnalyticsReportBody = Pick<
  AnalyticsReport,
  "breakdowns" | "charts" | "cohorts" | "distributions" | "kpis"
> & {
  /** The collected series the report reads. */
  collected: readonly AnalyticsCollected[];
  notices: readonly AnalyticsReport["notices"][number][];
};

export type AnalyticsReportBuilder = (
  context: AnalyticsReportContext,
) => Promise<AnalyticsReportBody>;

/**
 * The authorized sources a report counts after its filters, or `null` when a
 * filter names nothing this admin may see - unknown and forbidden look alike.
 */
export const filterAnalyticsSources = (
  access: Pick<AnalyticsAccess, "restricted" | "sources" | "reports">,
  {
    report,
    section,
    type,
  }: { report: AnalyticsReportId; section: null | string; type: null | string },
): Pick<AnalyticsReportContext, "restricted" | "sources"> | null => {
  const plugin = access.reports.find(({ info }) => info.id === report);
  const eligible = plugin
    ? access.sources.filter(source =>
        plugin.info.sourceKeys.includes(source.key),
      )
    : access.sources;
  const sources = eligible.flatMap((source): FilteredAnalyticsSource[] => {
    if (type !== null && source.key !== type) return [];
    if (section === null) return [{ ...source, sectionId: null }];
    const match = source.read.sections.find(
      ({ id }) => analyticsSectionKey(source.registered, id) === section,
    );

    return match ? [{ ...source, sectionId: match.id }] : [];
  });
  if ((type !== null || section !== null) && sources.length === 0) return null;

  return {
    restricted:
      section === null &&
      ((type === null && !plugin && access.restricted) ||
        sources.some(source => source.read.restricted)),
    sources,
  };
};

/**
 * Runs one report query. The name leads the statement, so a slow one can be
 * told apart in `pg_stat_statements` and the logs. Select counts as `int` or
 * `float8` and everything else as text: those read alike with every driver.
 *
 * Just-in-time compilation is off for it. Postgres turns it on by estimated
 * cost, and compiling these many-branched statements took longer than running
 * them. `set local` needs the transaction and ends with it.
 */
export const readAnalyticsRows = async <T extends Record<string, unknown>>(
  c: Context,
  name: string,
  query: SQL,
): Promise<T[]> => {
  if (!/^[a-zA-Z0-9_-]+$/.test(name))
    throw new Error("Invalid analytics statement name.");
  const rows = await c.get("db").transaction(async tx => {
    await tx.execute(sql`set local jit = off`);

    return await tx.execute<T>(
      sql`${sql.raw(`/* analytics:${name} */ `)}${query}`,
    );
  });

  return [...rows] as T[];
};

const timestamp = (date: Date): SQL => sql`${date.toISOString()}::timestamp`;

/** The first day a report reads: that of the period before, when it compares. */
export const firstPlanDay = ({
  previous,
  range,
}: Pick<AnalyticsPlan, "previous" | "range">): string =>
  previous?.start ?? range.start;

/** The report's days and the period before, as a condition on a `date`. */
export const withinDays = (
  column: SQL,
  { end, start }: AnalyticsDayRange,
): SQL => sql`(${column} >= ${start}::date and ${column} <= ${end}::date)`;

/** `column` within `days` and not after the cutoff. */
export const withinInstants = (
  column: SQL,
  days: AnalyticsDayRange,
  { cutoff }: Pick<AnalyticsPlan, "cutoff">,
): SQL => {
  const { from, to } = analyticsInstants(days);

  return sql`(${column} >= ${timestamp(from)} and ${column} < ${timestamp(to)} and ${column} <= ${timestamp(cutoff)})`;
};

/** `column` within both periods and not after the cutoff. */
export const withinPlan = (column: SQL, plan: AnalyticsPlan): SQL =>
  withinInstants(
    column,
    { end: plan.range.end, start: firstPlanDay(plan) },
    plan,
  );

/** `true` for the selected period, `false` for the one before. */
export const isCurrent = (day: SQL, plan: Pick<AnalyticsPlan, "range">): SQL =>
  sql`(${day} >= ${plan.range.start}::date)`;

export const untilCutoff = (column: SQL, plan: Pick<AnalyticsPlan, "cutoff">) =>
  sql`(${column} <= ${timestamp(plan.cutoff)})`;

export const cutoffInstant = ({ cutoff }: Pick<AnalyticsPlan, "cutoff">): SQL =>
  timestamp(cutoff);

/** Limits an item select aliased `i` to the filtered section. */
export const inFilteredSection = (source: FilteredAnalyticsSource): SQL =>
  source.sectionId === null
    ? sql`true`
    : sql`${source.sectionId}::text = any(i."sectionIds")`;

/** Joins the public, authorized items a stored text id points at, as `i`. */
export const joinItems = (source: FilteredAnalyticsSource, id: SQL): SQL =>
  sql`join ${source.read.items} i on i."itemId" = ${typedContentId(id, source.idStrategy)} and ${inFilteredSection(source)}`;
