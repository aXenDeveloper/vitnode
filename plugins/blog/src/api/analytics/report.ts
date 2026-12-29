import type {
  AnalyticsPluginContext,
  RangeValue,
} from "@vitnode/api/analytics";

import {
  defineAnalyticsMetric,
  defineAnalyticsReport,
  inFilteredSection,
  isCurrent,
  knownValue,
  readAnalyticsContent,
  readAnalyticsRows,
  withinPlan,
} from "@vitnode/api/analytics";
import { sql } from "drizzle-orm";

import { blogReport } from "@/analytics";
import { blog_comments } from "@/database/comments";

const BINS = [
  "one",
  "two_to_four",
  "five_to_nine",
  "ten_to_nineteen",
  "twenty_plus",
] as const;

/**
 * Count distinct articles per period, including older articles with new
 * comments. Only the authorized comment source decides which comments count.
 */
const readDiscussions = async ({
  c,
  plan,
  sources,
}: AnalyticsPluginContext) => {
  const comments = sources.find(
    source => source.registered.definition.id === "comments",
  );
  if (!comments)
    throw new Error("Blog analytics requires the comments source.");
  const rows = await readAnalyticsRows<{
    current: boolean;
    bin: number;
    articles: number;
  }>(
    c,
    "blog-discussions",
    sql`
      with discussions as (
        select ${isCurrent(sql`i."publishedAt"::date`, plan)} as current,
               ${blog_comments.article} as article, count(*) as comments
        from ${comments.read.items} i
        join ${blog_comments} on ${blog_comments.id} = i."itemId"
        where ${withinPlan(sql`i."publishedAt"`, plan)} and ${inFilteredSection(comments)}
        group by 1, 2
      )
      select current, width_bucket(comments, array[2, 5, 10, 20]::bigint[]) as bin,
             count(*)::int as articles
      from discussions group by 1, 2`,
  );
  const bins = BINS.map(id => ({ id, count: 0 }));
  let current = 0;
  let previous = 0;
  for (const row of rows) {
    if (row.current) {
      bins[row.bin].count = row.articles;
      current += row.articles;
    } else {
      previous += row.articles;
    }
  }
  const discussed: RangeValue = ({ start }) =>
    knownValue(start === plan.range.start ? current : previous);
  return { bins, discussed };
};

const CATEGORY_METRICS = ["roots", "replies", "views", "reactions"] as const;

/** Publishing and discussion across the blog categories this admin can read. */
export const blogAnalyticsReport = defineAnalyticsReport({
  ...blogReport,
  sources: ["articles", "comments"],
  filters: { section: true },
  metrics: {
    // Give the two lines the first two contrasting chart colors.
    replies: defineAnalyticsMetric({ unit: "count" }),
    reactions: defineAnalyticsMetric({ unit: "count" }),
    roots: defineAnalyticsMetric({ unit: "count" }),
    views: defineAnalyticsMetric({ unit: "count" }),
    discussed: defineAnalyticsMetric({ unit: "count" }),
  },
  panels: [
    { type: "kpi", metrics: [...CATEGORY_METRICS, "discussed"] },
    { type: "trend", id: "activity", metrics: ["replies", "reactions"] },
    { type: "distribution", id: "discussion", metric: "discussed" },
    { type: "breakdown", id: "categories", metrics: [...CATEGORY_METRICS] },
  ],
  overview: [...CATEGORY_METRICS],
  read: async context => {
    if (context.tableOnly)
      return { rows: (await readAnalyticsContent(context)).rows };
    const [content, discussions] = await Promise.all([
      readAnalyticsContent(context),
      readDiscussions(context),
    ]);
    return {
      ...content,
      values: { ...content.values, discussed: discussions.discussed },
      distributions: { discussion: discussions.bins },
    };
  },
});
