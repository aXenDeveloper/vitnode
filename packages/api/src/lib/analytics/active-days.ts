/**
 * `core_analytics_active_days`: how many distinct members were active in the
 * 1, 7 and 30 days ending on each day. Rows are always replaced from the
 * member days, never added to, so building one again is harmless. Server-only.
 */
import { asc, inArray, type SQL, sql } from "drizzle-orm";

import type { ContentDatabase } from "@/content/server/service";

import {
  core_analytics_active_days,
  core_analytics_member_days,
} from "@/database/analytics";

import type { AnalyticsDayRange } from "./range";

import { listCoveredDays, loadAnalyticsCoverage } from "./coverage";
import { addAnalyticsDays, analyticsDayOf, analyticsInstants } from "./range";

/** Days one query builds; it reads the facts of 29 more. */
export const ACTIVE_DAYS_PER_BATCH = 30;

/** The longest trailing window: a changed day also moves the 29 after it. */
const WINDOW_DAYS = 30;

/** Heartbeats of the last minutes of a day may still be on their way in. */
const SETTLE_MS = 60 * 60_000;

/** Later than everything: an open-ended `to`. */
const LAST_DAY = "9999-12-01";
const FIRST_DAY = "0001-01-01";

/** `computedAt` of a placeholder: a day nothing was ever counted for. */
const NEVER_BUILT = new Date(0);

/** Whether a row holds real counts, if perhaps outdated, or is a placeholder. */
export const isActiveDayBuilt = (computedAt: Date): boolean =>
  computedAt.getTime() !== NEVER_BUILT.getTime();

const active = core_analytics_active_days;
const facts = core_analytics_member_days;

/**
 * Marks the days `days` selects (one column, `day`) as waiting to be built.
 * Days without a row get a placeholder: a refresh that is running and has
 * read the old facts must find the mark when it writes.
 */
const markDays = async (db: ContentDatabase, days: SQL): Promise<void> => {
  // In day order, like the refresh, so the two cannot deadlock.
  await db.execute(sql`insert into ${active} as target
    ("day", "active1", "active7", "active30", "computedAt", "dirtyAt")
    select marked."day", 0, 0, 0,
      ${sql.param(NEVER_BUILT, active.computedAt)}::timestamp,
      clock_timestamp() at time zone 'utc'
    from (${days}) marked
    order by marked."day"
    on conflict ("day") do update set "dirtyAt" = excluded."dirtyAt"`);
};

/**
 * Marks the built days of a range, and the 29 after it whose windows reach
 * into it, to be built again. Call it after changing `core_analytics_member_days`
 * by hand. Days never built need no mark.
 */
export const markActiveDaysDirty = async (
  db: ContentDatabase,
  { from = FIRST_DAY, to = LAST_DAY }: { from?: string; to?: string } = {},
): Promise<void> => {
  const end = to === LAST_DAY ? to : addAnalyticsDays(to, WINDOW_DAYS - 1);
  await markDays(
    db,
    sql`select "day" from ${active}
      where "day" between ${from}::date and ${end}::date`,
  );
};

/**
 * Marks every finished day a member counted in. Runs inside the transaction
 * that erases the account, before its member days are gone.
 */
export const markMemberActiveDaysDirty = async (
  tx: ContentDatabase,
  userId: number,
  now = new Date(),
): Promise<void> => {
  await markDays(
    tx,
    sql`select distinct ${facts.day} + reach.days as "day"
      from ${facts}
      cross join generate_series(0, ${WINDOW_DAYS - 1}::int) reach(days)
      where ${facts.userId} = ${userId}
        and ${facts.day} + reach.days < ${analyticsDayOf(now)}::date`,
  );
};

/**
 * Compares the daily counts with the member days of `range` and marks the days
 * that differ. Finds rows somebody removed or restored behind the API's back.
 */
export const markDriftedActiveDays = async (
  db: ContentDatabase,
  { end, start }: AnalyticsDayRange,
): Promise<void> => {
  await markDays(
    db,
    sql`select distinct built."day"
      from (
        select a."day" from ${active} a
        left join (
          select "day", count(*) as members from ${facts}
          where "day" between ${start}::date and ${end}::date
          group by "day"
        ) f on f."day" = a."day"
        where a."day" between ${start}::date and ${end}::date
          and a."dirtyAt" is null
          and a."active1" <> coalesce(f.members, 0)
      ) drifted
      join ${active} built
        on built."day" between drifted."day" and drifted."day" + ${WINDOW_DAYS - 1}::int`,
  );
};

/** What separates the table from the days it should hold. */
export interface ActiveDayWork {
  /** Finished covered days to build, oldest first. */
  pending: string[];
  /** Rows of days that are not covered (any more). */
  stray: string[];
  /** Of `pending`, those a report has no or outdated counts of. */
  unbuilt: number;
}

export const loadActiveDayWork = async (
  db: ContentDatabase,
  now = new Date(),
): Promise<ActiveDayWork> => {
  const [intervals, rows] = await Promise.all([
    loadAnalyticsCoverage(db),
    db
      .select({
        computedAt: active.computedAt,
        day: active.day,
        dirtyAt: active.dirtyAt,
      })
      .from(active)
      .orderBy(asc(active.day)),
  ]);
  const covered = listCoveredDays(intervals, "member_activity", {
    end: addAnalyticsDays(analyticsDayOf(now), -1),
    start: FIRST_DAY,
  });
  const rowOf = new Map(rows.map(row => [row.day, row]));
  const isUnbuilt = (day: string): boolean => {
    const row = rowOf.get(day);

    return !row || row.dirtyAt !== null;
  };
  const isEarly = (day: string): boolean => {
    const { to } = analyticsInstants({ end: day, start: day });
    const computedAt = rowOf.get(day)?.computedAt.getTime() ?? 0;

    return computedAt < to.getTime() + SETTLE_MS;
  };
  const known = new Set(covered);

  return {
    pending: covered.filter(day => isUnbuilt(day) || isEarly(day)),
    stray: rows.map(({ day }) => day).filter(day => !known.has(day)),
    unbuilt: covered.filter(isUnbuilt).length,
  };
};

export const deleteActiveDays = async (
  db: ContentDatabase,
  days: readonly string[],
): Promise<void> => {
  if (days.length > 0) await db.delete(active).where(inArray(active.day, days));
};

/** Cuts `days` (ordered) into groups that each fit one query's window. */
export const batchActiveDays = (days: readonly string[]): string[][] => {
  const batches: string[][] = [];
  let last = "";
  for (const day of days) {
    const batch = batches.at(-1);
    if (batch && day <= last) {
      batch.push(day);
      continue;
    }
    batches.push([day]);
    last = addAnalyticsDays(day, ACTIVE_DAYS_PER_BATCH - 1);
  }

  return batches;
};

/**
 * Builds one batch from {@link batchActiveDays} in a single statement.
 *
 * A member's activity on a day keeps them in an N-day window for N days, or
 * until their next active day takes over. So each fact adds one member on its
 * day and removes one when it stops counting; the running sum is the exact
 * distinct count, from one pass over the facts instead of one per day.
 *
 * A day marked while this ran stays marked: the mark it read is compared with
 * the one it finds when it writes.
 */
export const buildActiveDays = async (
  db: ContentDatabase,
  days: readonly string[],
  now = new Date(),
): Promise<void> => {
  const start = days.at(0);
  const end = days.at(-1);
  if (start === undefined || end === undefined) return;
  const from = addAnalyticsDays(start, 1 - WINDOW_DAYS);
  const list = sql.join(
    days.map(day => sql`${day}::date`),
    sql`, `,
  );

  await db.execute(sql`with
    facts as (
      select "day",
        lead("day") over (partition by "userId" order by "day") as "next"
      from ${facts}
      where "day" between ${from}::date and ${end}::date
    ),
    held as (
      select "day",
        least(coalesce("next" - "day", ${WINDOW_DAYS}::int), ${WINDOW_DAYS}::int) as gap,
        count(*) as members
      from facts group by 1, 2
    ),
    windows(size) as (values (1), (7), (30)),
    changes as (
      select size, "day", sum(change) as change from (
        select size, "day", members as change from held cross join windows
        union all
        select size, "day" + least(gap, size), -members
        from held cross join windows
      ) steps group by 1, 2
    ),
    running as (
      select calendar."day", windows.size,
        sum(coalesce(changes.change, 0)) over (
          partition by windows.size order by calendar."day"
        ) as members
      from (
        select ${from}::date + step as "day"
        from generate_series(0, ${end}::date - ${from}::date) step
      ) calendar
      cross join windows
      left join changes
        on changes.size = windows.size and changes."day" = calendar."day"
    )
    insert into ${active} as target
      ("day", "active1", "active7", "active30", "computedAt", "dirtyAt")
    select running."day",
      max(running.members) filter (where running.size = 1),
      max(running.members) filter (where running.size = 7),
      max(running.members) filter (where running.size = 30),
      ${sql.param(now, active.computedAt)}::timestamp,
      seen."dirtyAt"
    from running
    left join ${active} seen on seen."day" = running."day"
    where running."day" in (${list})
    group by running."day", seen."dirtyAt"
    order by running."day"
    on conflict ("day") do update set
      "active1" = excluded."active1",
      "active7" = excluded."active7",
      "active30" = excluded."active30",
      "computedAt" = excluded."computedAt",
      "dirtyAt" = case
        when target."dirtyAt" is distinct from excluded."dirtyAt"
        then target."dirtyAt"
      end`);
};
