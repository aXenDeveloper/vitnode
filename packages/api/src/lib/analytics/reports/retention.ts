/**
 * Whether members come back: N days after they joined, and week by week. The
 * database answers per signup day; which days count is decided here.
 */
import { sql } from "drizzle-orm";

import type { AnalyticsReason, AnalyticsValue } from "../contract";
import type { AnalyticsDayRange } from "../range";
import type { AnalyticsReportBuilder, AnalyticsReportContext } from "./context";

import { ANALYTICS_COHORT_WEEKS } from "../contract";
import { isCoveredDay } from "../coverage";
import {
  addAnalyticsDays,
  analyticsBuckets,
  listAnalyticsDays,
} from "../range";
import { readAnalyticsRows, withinPlan } from "./context";
import {
  collectionReason,
  periodKpi,
  ratioValue,
  unknownValue,
} from "./values";

export const RETURN_DAYS = [1, 7, 30] as const;

type ReturnDay = (typeof RETURN_DAYS)[number];

/** The members who joined on one UTC day. */
export interface SignupDay {
  /** How many were active exactly N days later. */
  returned: Record<ReturnDay, number>;
  size: number;
  /** W0 first: how many were active at least once in each week after joining. */
  weeks: number[];
}

type Coverage = Pick<AnalyticsReportContext, "coverage"> & {
  /** The current, unfinished UTC day. */
  today: string;
};

/**
 * The share of a period's signups active exactly `after` days later. Only
 * signups whose day has come, finished and was counted are in it, on both
 * sides of the fraction.
 */
export const returnRate = (
  signups: ReadonlyMap<string, SignupDay>,
  period: AnalyticsDayRange,
  after: ReturnDay,
  { coverage, today }: Coverage,
): AnalyticsValue => {
  let returned = 0;
  let eligible = 0;
  let reason: AnalyticsReason = "no_eligible";
  for (const day of listAnalyticsDays(period)) {
    const signup = signups.get(day);
    if (!signup || signup.size === 0) continue;
    const target = addAnalyticsDays(day, after);
    if (target >= today) {
      reason = "immature";
    } else if (isCoveredDay(coverage, "member_activity", target)) {
      eligible += signup.size;
      returned += signup.returned[after];
    } else if (reason !== "immature") {
      reason =
        collectionReason(coverage, "member_activity", {
          end: target,
          start: target,
        }) ?? reason;
    }
  }

  return ratioValue(returned, eligible, reason);
};

/**
 * The members who joined in `cohort`'s days and week by week how many of them
 * were active. A week shows once the last of them has completed it.
 */
export const cohortRow = (
  signups: ReadonlyMap<string, SignupDay>,
  cohort: AnalyticsDayRange,
  { coverage, today }: Coverage,
): { cells: AnalyticsValue[]; size: number } => {
  const days = listAnalyticsDays(cohort).filter(
    day => (signups.get(day)?.size ?? 0) > 0,
  );
  const size = days.reduce(
    (total, day) => total + (signups.get(day)?.size ?? 0),
    0,
  );
  const [first] = days;
  const last = days.at(-1);

  return {
    cells: Array.from({ length: ANALYTICS_COHORT_WEEKS }, (_, week) => {
      if (first === undefined || last === undefined) {
        return unknownValue("no_eligible");
      }
      const window = {
        end: addAnalyticsDays(last, week * 7 + 6),
        start: addAnalyticsDays(first, week * 7),
      };
      if (window.end >= today) return unknownValue("immature");
      const reason = collectionReason(coverage, "member_activity", window);
      if (reason) return unknownValue(reason);

      return ratioValue(
        days.reduce(
          (total, day) => total + (signups.get(day)?.weeks[week] ?? 0),
          0,
        ),
        size,
      );
    }),
    size,
  };
};

interface SignupRow extends Record<string, unknown> {
  day: string;
  returned1: number;
  returned30: number;
  returned7: number;
  size: number;
  weeks: string;
}

/**
 * Per signup day: its size, who was active exactly 1, 7 and 30 days later and
 * who was active in each of the first nine weeks. Every member's days are read
 * once, from the primary key.
 */
const readSignupDays = async ({
  c,
  plan,
}: AnalyticsReportContext): Promise<Map<string, SignupDay>> => {
  const lastDay = ANALYTICS_COHORT_WEEKS * 7 - 1;
  const rows = await readAnalyticsRows<SignupRow>(
    c,
    "retention",
    sql`with members as (select u."createdAt"::date as day, a.returned1, a.returned7, a.returned30, a.weeks from core_users u cross join lateral (select coalesce(bool_or(m.day = u."createdAt"::date + 1), false) as returned1, coalesce(bool_or(m.day = u."createdAt"::date + 7), false) as returned7, coalesce(bool_or(m.day = u."createdAt"::date + 30), false) as returned30, coalesce(bit_or(1 << ((m.day - u."createdAt"::date) / 7)), 0) as weeks from core_analytics_member_days m where m."userId" = u.id and m.day >= u."createdAt"::date and m.day <= u."createdAt"::date + ${sql.raw(String(lastDay))} and m.day <= ${plan.today}::date) a where ${withinPlan(sql`u."createdAt"`, plan)}) select to_char(day, 'YYYY-MM-DD') as day, count(*)::int as size, (count(*) filter (where returned1))::int as returned1, (count(*) filter (where returned7))::int as returned7, (count(*) filter (where returned30))::int as returned30, json_build_array(${sql.join(
      Array.from(
        { length: ANALYTICS_COHORT_WEEKS },
        (_, week) =>
          sql`count(*) filter (where weeks & ${sql.raw(String(1 << week))} <> 0)`,
      ),
      sql`, `,
    )})::text as weeks from members group by day`,
  );

  return new Map(
    rows.map(row => [
      row.day,
      {
        returned: {
          1: row.returned1,
          30: row.returned30,
          7: row.returned7,
        },
        size: row.size,
        weeks: (JSON.parse(row.weeks) as unknown[]).map(Number),
      },
    ]),
  );
};

export const buildRetentionReport: AnalyticsReportBuilder = async context => {
  const { plan } = context;
  const signups = await readSignupDays(context);
  const known = { coverage: context.coverage, today: plan.today };

  return {
    breakdowns: [],
    charts: [],
    cohorts: {
      rows: analyticsBuckets(plan.range, "week").map(week => ({
        ...week,
        ...cohortRow(signups, week, known),
      })),
    },
    collected: ["member_activity"],
    distributions: [],
    kpis: RETURN_DAYS.map(after =>
      periodKpi(plan, `retention_d${after}`, period =>
        returnRate(signups, period, after, known),
      ),
    ),
    notices: [],
  };
};
