/** Member activity: rolling 1, 7 and 30 day counts and period totals. */
import { sql } from "drizzle-orm";

import type { AnalyticsValue } from "../contract";
import type { AnalyticsReportContext } from "./context";
import type { RangeValue } from "./values";

import { isActiveDayBuilt } from "../active-days";
import { addAnalyticsDays } from "../range";
import {
  firstPlanDay,
  readAnalyticsRows,
  withinDays,
  withinPlan,
} from "./context";
import {
  collectionReason,
  knownValue,
  ratioValue,
  unknownValue,
} from "./values";

/** The distinct members of the 1, 7 and 30 days ending on one day. */
export interface RollingActive {
  active1: number;
  active30: number;
  active7: number;
  /** Never built. A day that only waits to be built again has its last counts. */
  pending: boolean;
}

export const ROLLING_DAYS = { dau: 1, mau: 30, wau: 7 } as const;

type RollingMetric = keyof typeof ROLLING_DAYS;

const COLUMNS = {
  dau: "active1",
  mau: "active30",
  wau: "active7",
} as const satisfies Record<RollingMetric, keyof RollingActive>;

/**
 * A rolling count on one day. Every day of its window must have been counted,
 * so a month needs 30 covered days, not just the one it is shown on.
 */
export const rollingValue = (
  metric: RollingMetric,
  day: string,
  days: ReadonlyMap<string, RollingActive>,
  coverage: AnalyticsReportContext["coverage"],
): AnalyticsValue => {
  const reason = collectionReason(coverage, "member_activity", {
    end: day,
    start: addAnalyticsDays(day, 1 - ROLLING_DAYS[metric]),
  });
  if (reason) return unknownValue(reason);
  const row = days.get(day);
  if (!row || row.pending) return unknownValue("pending");

  return knownValue(row[COLUMNS[metric]]);
};

/** Daily over monthly active members: how many of a month's come on one day. */
export const stickinessValue = (
  day: string,
  days: ReadonlyMap<string, RollingActive>,
  coverage: AnalyticsReportContext["coverage"],
): AnalyticsValue => {
  const mau = rollingValue("mau", day, days, coverage);
  const dau = rollingValue("dau", day, days, coverage);
  if (mau.value === null) return mau;
  if (dau.value === null) return dau;

  return ratioValue(dau.value, mau.value);
};

/** Samples a rolling metric on the last day of a range or bucket. */
export const rollingAt =
  (
    { coverage }: Pick<AnalyticsReportContext, "coverage">,
    metric: "dau_mau" | RollingMetric,
    days: ReadonlyMap<string, RollingActive>,
  ): RangeValue =>
  ({ end }) =>
    metric === "dau_mau"
      ? stickinessValue(end, days, coverage)
      : rollingValue(metric, end, days, coverage);

interface RollingRow extends Record<string, unknown> {
  active1: number;
  active30: number;
  active7: number;
  /** Milliseconds since 1970. */
  computedAt: number;
  day: string;
}

/**
 * The rolling counts of the days a report shows. Days waiting to be built again
 * keep their last counts, and the report's status says `pending`: one erased
 * account must not blank the charts of the whole site. Finished days are read from
 * the rebuilt table; the current one is still changing, so it is counted now.
 */
export const readRollingActive = async ({
  c,
  plan,
}: AnalyticsReportContext): Promise<Map<string, RollingActive>> => {
  const range = { end: plan.range.end, start: firstPlanDay(plan) };
  const { today } = plan;
  const [finished, live] = await Promise.all([
    readAnalyticsRows<RollingRow>(
      c,
      "active-days",
      sql`select to_char(day, 'YYYY-MM-DD') as day, active1, active7, active30, (extract(epoch from "computedAt") * 1000)::float8 as "computedAt" from core_analytics_active_days where ${withinDays(sql`day`, range)} and day < ${today}::date`,
    ),
    plan.range.end === today
      ? readAnalyticsRows<RollingRow>(
          c,
          "active-today",
          sql`select ${today}::text as day, (count(*) filter (where last = ${today}::date))::int as active1, (count(*) filter (where last > ${today}::date - 7))::int as active7, count(*)::int as active30, ${plan.cutoff.getTime()}::float8 as "computedAt" from (select max(day) as last from core_analytics_member_days where ${withinDays(sql`day`, { end: today, start: addAnalyticsDays(today, -29) })} group by "userId") members`,
        )
      : [],
  ]);

  return new Map(
    [...finished, ...live].map(row => [
      row.day,
      {
        active1: row.active1,
        active30: row.active30,
        active7: row.active7,
        pending: !isActiveDayBuilt(new Date(row.computedAt)),
      },
    ]),
  );
};

/**
 * Members active at least once in each period. Walks the members and stops at
 * the first active day of each, instead of reading every fact of a year.
 */
export const readActiveMembers = async ({
  c,
  coverage,
  plan,
}: AnalyticsReportContext): Promise<RangeValue> => {
  const periods = [plan.range, ...(plan.previous ? [plan.previous] : [])];
  const counts = new Map(
    await Promise.all(
      periods.map(async period => {
        const reason = collectionReason(coverage, "member_activity", period);
        if (reason) return [period.start, unknownValue(reason)] as const;
        const [row] = await readAnalyticsRows<{ members: number }>(
          c,
          "active-members",
          sql`select count(*)::int as members from core_users u where exists (select 1 from core_analytics_member_days m where m."userId" = u.id and ${withinDays(sql`m.day`, period)})`,
        );

        return [period.start, knownValue(row?.members ?? 0)] as const;
      }),
    ),
  );

  return ({ start }) => counts.get(start) ?? unknownValue("pending");
};

/** Members who joined on each day and still have their account. */
export const readRegistrations = async ({
  c,
  plan,
}: AnalyticsReportContext): Promise<Map<string, number>> => {
  const rows = await readAnalyticsRows<{ day: string; members: number }>(
    c,
    "registrations",
    sql`select to_char("createdAt"::date, 'YYYY-MM-DD') as day, count(*)::int as members from core_users where ${withinPlan(sql`"createdAt"`, plan)} group by "createdAt"::date`,
  );

  return new Map(rows.map(({ day, members }) => [day, members]));
};
