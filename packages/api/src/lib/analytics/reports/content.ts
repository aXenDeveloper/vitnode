import type { AnalyticsKpi, AnalyticsMetricId } from "../contract";
import type { AnalyticsPluginContext } from "../plugin-report";
import type { ContentCounts } from "./content-counts";
import type { AnalyticsReportBuilder, AnalyticsReportContext } from "./context";
import type { RangeValue } from "./values";

import { precedingAnalyticsRange } from "../range";
import {
  itemsBreakdown,
  sectionsBreakdown,
  typesBreakdown,
} from "./content-breakdowns";
import {
  type ContributorCounts,
  readContributors,
  readPublications,
  readReactions,
  readViews,
} from "./content-counts";
import {
  bucketSeries,
  collectedSum,
  knownValue,
  periodKpi,
  recordedSum,
  reportChart,
} from "./values";

/** Every source's counts of a day added up. */
export const totalByDay = (
  { sources }: Pick<ContentCounts, "sources">,
  keys: Iterable<string> = sources.keys(),
): Map<string, number> => {
  const total = new Map<string, number>();
  for (const key of keys) {
    const days = sources.get(key);
    if (!days) continue;
    for (const [day, count] of days) {
      total.set(day, (total.get(day) ?? 0) + count);
    }
  }

  return total;
};

/** Views of the authorized content, unknown for days they were not counted. */
export const viewsValue = (
  { coverage }: Pick<AnalyticsReportContext, "coverage">,
  counts: ContentCounts,
): RangeValue => collectedSum(totalByDay(counts), coverage, "content_views");

export const contributorsKpi = (
  { plan }: Pick<AnalyticsReportContext, "plan">,
  counts: Pick<ContributorCounts, "current" | "previous">,
): AnalyticsKpi => {
  const before = precedingAnalyticsRange(plan.range).start;

  return periodKpi(plan, "contributors", ({ start }) =>
    knownValue(start === before ? counts.previous : counts.current),
  );
};

type ContentContext = Pick<
  AnalyticsPluginContext,
  "c" | "coverage" | "plan" | "sources"
>;

const readContentCounts = async (context: ContentContext) => {
  const [publications, views, reactions] = await Promise.all([
    readPublications(context, { sections: true }),
    readViews(context, { sections: true }),
    readReactions(context, { sections: true }),
  ]);
  return { publications, views, reactions };
};

const contentNotices = ({
  publications,
  views,
  reactions,
}: Awaited<ReturnType<typeof readContentCounts>>) =>
  publications.multipleSections ||
  views.multipleSections ||
  reactions.multipleSections
    ? (["multiple_sections"] as const)
    : ([] as const);

/**
 * Read the Content report's counts for the plugin's filtered sources.
 * Returns period metrics and section rows keyed by roots, replies, views and
 * reactions. Views retain collection gaps. Include the returned notices and
 * collected series when displaying these numbers.
 */
export const readAnalyticsContent = async (context: AnalyticsPluginContext) => {
  const counts = await readContentCounts(context);
  const published = (kind: "root" | "reply") =>
    recordedSum(
      totalByDay(
        counts.publications,
        context.sources
          .filter(source => source.kind === kind)
          .map(source => source.key),
      ),
    );
  return {
    values: {
      roots: published("root"),
      replies: published("reply"),
      reactions: recordedSum(totalByDay(counts.reactions)),
      views: viewsValue(context, counts.views),
    },
    rows: sectionsBreakdown(context, counts).rows,
    notices: contentNotices(counts),
    collected: context.sources.some(source => source.views)
      ? (["content_views"] as const)
      : ([] as const),
  };
};

export const buildContentReport: AnalyticsReportBuilder = async context => {
  const { plan, sources } = context;
  const [counts, contributors, items] = await Promise.all([
    readContentCounts(context),
    readContributors(context),
    itemsBreakdown(context, 1),
  ]);
  const { publications, views, reactions } = counts;
  const hasViews = sources.some(source => source.views);
  const hasReactions = sources.some(source => source.reactions);
  const published = recordedSum(totalByDay(publications));
  const reacted = recordedSum(totalByDay(reactions));
  const viewed = viewsValue(context, views);
  const kpi = (id: AnalyticsMetricId, valueOf: RangeValue) =>
    periodKpi(plan, id, valueOf);

  return {
    breakdowns: [
      typesBreakdown(context, { publications, reactions, views }),
      sectionsBreakdown(context, counts),
      ...(sources.some(source => source.kind === "root") ? [items] : []),
    ],
    charts: [
      reportChart(
        plan,
        "publications",
        "sum",
        sources.map(({ key }) =>
          bucketSeries(
            plan,
            "publications",
            recordedSum(publications.sources.get(key) ?? new Map()),
            key,
          ),
        ),
      ),
      ...(hasViews
        ? [
            reportChart(plan, "views", "sum", [
              bucketSeries(plan, "views", viewed),
            ]),
          ]
        : []),
      ...(hasReactions
        ? [
            reportChart(plan, "reactions", "sum", [
              bucketSeries(plan, "reactions", reacted),
            ]),
          ]
        : []),
    ],
    cohorts: null,
    collected: hasViews ? ["content_views"] : [],
    distributions: [],
    kpis: [
      kpi("publications", published),
      ...(hasViews ? [kpi("views", viewed)] : []),
      ...(hasReactions ? [kpi("reactions", reacted)] : []),
      contributorsKpi(context, contributors),
    ],
    notices: contentNotices(counts),
  };
};
