import type { AnalyticsReportBuilder } from "./context";

import {
  readActiveMembers,
  readRegistrations,
  readRollingActive,
  rollingAt,
} from "./activity";
import { totalByDay, viewsValue } from "./content";
import { itemsBreakdown, typesBreakdown } from "./content-breakdowns";
import { readPublications, readViews } from "./content-counts";
import { bucketSeries, periodKpi, recordedSum, reportChart } from "./values";

export const buildOverviewReport: AnalyticsReportBuilder = async context => {
  const { plan, sources } = context;
  const [registrations, activeMembers, rolling, publications, views, items] =
    await Promise.all([
      readRegistrations(context),
      readActiveMembers(context),
      readRollingActive(context),
      readPublications(context, { sections: false }),
      readViews(context, { sections: false }),
      itemsBreakdown(context, 1),
    ]);
  const joined = recordedSum(registrations);
  const published = recordedSum(totalByDay(publications));
  const viewed = viewsValue(context, views);
  const hasContent = sources.length > 0;
  const hasViews = sources.some(source => source.views);

  return {
    breakdowns: hasContent
      ? [
          typesBreakdown(context, { publications, views }),
          ...(sources.some(source => source.kind === "root") ? [items] : []),
        ]
      : [],
    charts: [
      reportChart(plan, "registrations", "sum", [
        bucketSeries(plan, "registrations", joined),
      ]),
      reportChart(plan, "active", "last", [
        bucketSeries(plan, "dau", rollingAt(context, "dau", rolling)),
      ]),
      ...(hasContent
        ? [
            reportChart(plan, "publications", "sum", [
              bucketSeries(plan, "publications", published),
            ]),
          ]
        : []),
      ...(hasViews
        ? [
            reportChart(plan, "views", "sum", [
              bucketSeries(plan, "views", viewed),
            ]),
          ]
        : []),
    ],
    cohorts: null,
    collected: hasViews
      ? ["member_activity", "content_views"]
      : ["member_activity"],
    distributions: [],
    kpis: [
      periodKpi(plan, "registrations", joined),
      periodKpi(plan, "active_members", activeMembers),
      ...(hasContent ? [periodKpi(plan, "publications", published)] : []),
      ...(hasViews ? [periodKpi(plan, "views", viewed)] : []),
    ],
    notices: [],
  };
};
