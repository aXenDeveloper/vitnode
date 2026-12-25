import type { AnalyticsReportBuilder } from "./context";

import { analyticsWeekStart } from "../range";
import {
  readActiveMembers,
  readRegistrations,
  readRollingActive,
  rollingAt,
} from "./activity";
import { contributorsKpi } from "./content";
import { readContributors } from "./content-counts";
import {
  analyticsMetric,
  bucketSeries,
  knownValue,
  periodKpi,
  recordedSum,
  reportChart,
} from "./values";

export const buildMembersReport: AnalyticsReportBuilder = async context => {
  const { plan, sources } = context;
  const [registrations, activeMembers, rolling, contributors] =
    await Promise.all([
      readRegistrations(context),
      readActiveMembers(context),
      readRollingActive(context),
      readContributors(context),
    ]);
  const joined = recordedSum(registrations);
  const stickiness = rollingAt(context, "dau_mau", rolling);
  const calendarStart = (day: string) =>
    plan.grain === "day"
      ? day
      : plan.grain === "week"
        ? analyticsWeekStart(day)
        : `${day.slice(0, 7)}-01`;

  return {
    breakdowns: [],
    charts: [
      reportChart(plan, "registrations", "sum", [
        bucketSeries(plan, "registrations", joined),
      ]),
      reportChart(
        plan,
        "active",
        "last",
        (["dau", "wau", "mau"] as const).map(metric =>
          bucketSeries(plan, metric, rollingAt(context, metric, rolling)),
        ),
      ),
      reportChart(plan, "stickiness", "last", [
        bucketSeries(plan, "dau_mau", stickiness),
      ]),
      ...(sources.length > 0
        ? [
            reportChart(plan, "contributors", "distinct", [
              {
                ...analyticsMetric("contributors"),
                points: plan.buckets.map(({ start }) =>
                  knownValue(
                    contributors.buckets.current.get(calendarStart(start)) ?? 0,
                  ),
                ),
                previous:
                  plan.previousBuckets?.map(({ start }) =>
                    knownValue(
                      contributors.buckets.previous.get(calendarStart(start)) ??
                        0,
                    ),
                  ) ?? null,
                source: null,
              },
            ]),
          ]
        : []),
    ],
    cohorts: null,
    collected: ["member_activity"],
    distributions: [],
    kpis: [
      periodKpi(plan, "registrations", joined),
      periodKpi(plan, "active_members", activeMembers),
      periodKpi(plan, "dau_mau", stickiness),
      ...(sources.length > 0 ? [contributorsKpi(context, contributors)] : []),
    ],
    notices: [],
  };
};
