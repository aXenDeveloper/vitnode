/**
 * Which UTC days the collected series (member activity, dated views) are
 * complete for. Reports read it to tell "nobody came" from "nobody counted".
 */
import { and, asc, eq, gt, isNull, sql } from "drizzle-orm";

import type { ContentDatabase } from "@/content/server/service";

import {
  core_analytics_coverage,
  core_analytics_state,
} from "@/database/analytics";

import type { AnalyticsDayRange } from "./range";

import { ANALYTICS_COLLECTED, type AnalyticsCollected } from "./contract";
import {
  addAnalyticsDays,
  analyticsDayOf,
  analyticsDaysBetween,
  countAnalyticsDays,
  listAnalyticsDays,
} from "./range";

/** A stretch of whole UTC days a series is complete for. */
export interface AnalyticsCoverageInterval {
  /** Last day, inclusive; `null` while collection is on. */
  end: null | string;
  series: AnalyticsCollected;
  start: string;
}

/** The rows of `core_analytics_state`: one background job never clears the other's failure. */
export const ANALYTICS_STATE_ID = { reconcile: 2, refresh: 1 } as const;

/** The site's own collection; a demo run owns rows under another name. */
export const ANALYTICS_COLLECTOR = "collector";

/**
 * Every covered interval of both series, whoever owns it, without the days
 * already purged. Ordered by start; intervals of different owners may overlap,
 * which the helpers below allow for. Server-only.
 */
export const loadAnalyticsCoverage = async (
  db: ContentDatabase,
): Promise<AnalyticsCoverageInterval[]> => {
  const [rows, [state]] = await Promise.all([
    db
      .select({
        end: core_analytics_coverage.endsOn,
        series: core_analytics_coverage.series,
        start: core_analytics_coverage.startsOn,
      })
      .from(core_analytics_coverage)
      .orderBy(asc(core_analytics_coverage.startsOn)),
    db
      .select({ keptFrom: core_analytics_state.keptFrom })
      .from(core_analytics_state)
      .where(eq(core_analytics_state.id, ANALYTICS_STATE_ID.refresh))
      .limit(1),
  ]);

  return clipCoverage(rows, state?.keptFrom ?? null);
};

/** `intervals` without the days before `keptFrom`. */
export const clipCoverage = (
  intervals: readonly AnalyticsCoverageInterval[],
  keptFrom: null | string,
): AnalyticsCoverageInterval[] =>
  keptFrom === null
    ? [...intervals]
    : intervals
        .filter(({ end }) => end === null || end >= keptFrom)
        .map(interval => ({
          ...interval,
          start: interval.start < keptFrom ? keptFrom : interval.start,
        }));

/** Whether `day` is complete for `series`; today is while collection is on. */
export const isCoveredDay = (
  intervals: readonly AnalyticsCoverageInterval[],
  series: AnalyticsCollected,
  day: string,
): boolean =>
  intervals.some(
    interval =>
      interval.series === series &&
      interval.start <= day &&
      (interval.end === null || interval.end >= day),
  );

/** How many days of `range` are covered, each counted once. */
export const countCoveredDays = (
  intervals: readonly AnalyticsCoverageInterval[],
  series: AnalyticsCollected,
  range: AnalyticsDayRange,
): number => {
  let covered = 0;
  let from = range.start;
  const ordered = intervals
    .filter(interval => interval.series === series)
    .sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  for (const { end, start } of ordered) {
    const first = start > from ? start : from;
    const last = end === null || end > range.end ? range.end : end;
    if (last < first) continue;
    covered += analyticsDaysBetween(first, last) + 1;
    from = addAnalyticsDays(last, 1);
  }

  return covered;
};

/**
 * Whether every day of `range` is covered. A trailing window needs its own
 * check: the 30 days ending on `day` are `{ end: day, start: day - 29 }`.
 */
export const coverageOf = (
  intervals: readonly AnalyticsCoverageInterval[],
  series: AnalyticsCollected,
  range: AnalyticsDayRange,
): "full" | "none" | "partial" => {
  const covered = countCoveredDays(intervals, series, range);
  if (covered === 0) return "none";

  return covered === countAnalyticsDays(range) ? "full" : "partial";
};

/** The first covered day still kept, or `null` when there is none. */
export const coveredSince = (
  intervals: readonly AnalyticsCoverageInterval[],
  series: AnalyticsCollected,
): null | string =>
  intervals.reduce<null | string>(
    (first, interval) =>
      interval.series === series && (first === null || interval.start < first)
        ? interval.start
        : first,
    null,
  );

/** Every covered day from `range`, oldest first. */
export const listCoveredDays = (
  intervals: readonly AnalyticsCoverageInterval[],
  series: AnalyticsCollected,
  range: AnalyticsDayRange,
): string[] => {
  const since = coveredSince(intervals, series);
  if (since === null) return [];

  return listAnalyticsDays({
    end: range.end,
    start: since > range.start ? since : range.start,
  }).filter(day => isCoveredDay(intervals, series, day));
};

const ownOpenInterval = and(
  eq(core_analytics_coverage.owner, ANALYTICS_COLLECTOR),
  isNull(core_analytics_coverage.endsOn),
);

const lockCoverage = async (tx: ContentDatabase): Promise<void> => {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext(${"core_analytics_coverage"}))`,
  );
};

const openSeries = async (db: ContentDatabase): Promise<Set<string>> =>
  new Set(
    (
      await db
        .select({ series: core_analytics_coverage.series })
        .from(core_analytics_coverage)
        .where(ownOpenInterval)
    ).map(({ series }) => series),
  );

/**
 * Notes that collection is on. Today has already lost its first hours, so the
 * covered days start tomorrow. An interval that is open stays as it is: a
 * site that was down with collection on had no visits to miss. Server-only.
 */
export const openCoverage = async (
  db: ContentDatabase,
  now = new Date(),
): Promise<void> => {
  if ((await openSeries(db)).size === ANALYTICS_COLLECTED.length) return;

  await db.transaction(async tx => {
    await lockCoverage(tx);
    const open = await openSeries(tx);
    const missing = ANALYTICS_COLLECTED.filter(series => !open.has(series));
    if (missing.length === 0) return;

    const startsOn = addAnalyticsDays(analyticsDayOf(now), 1);
    await tx
      .insert(core_analytics_coverage)
      .values(missing.map(series => ({ series, startsOn })));
  });
};

/**
 * Notes that collection is off: the last covered day is yesterday, because
 * today will miss its last hours. An interval without one whole day is
 * dropped. Server-only.
 */
export const closeCoverage = async (
  db: ContentDatabase,
  now = new Date(),
): Promise<void> => {
  if ((await openSeries(db)).size === 0) return;

  const yesterday = addAnalyticsDays(analyticsDayOf(now), -1);
  await db.transaction(async tx => {
    await lockCoverage(tx);
    await tx
      .delete(core_analytics_coverage)
      .where(
        and(ownOpenInterval, gt(core_analytics_coverage.startsOn, yesterday)),
      );
    await tx
      .update(core_analytics_coverage)
      .set({ endsOn: yesterday })
      .where(ownOpenInterval);
  });
};

/**
 * Brings the collector's coverage in line with `analytics.collect`. Runs when
 * the API process starts and before every refresh; a no-op when nothing
 * changed. Several apps on one database need the same setting. Server-only.
 */
export const syncCoverage = async (
  db: ContentDatabase,
  collect: boolean,
  now = new Date(),
): Promise<void> => {
  await (collect ? openCoverage(db, now) : closeCoverage(db, now));
};
