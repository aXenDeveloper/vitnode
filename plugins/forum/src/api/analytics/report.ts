import type {
  AnalyticsBreakdown,
  AnalyticsPluginContext,
  FilteredAnalyticsSource,
  RangeValue,
} from "@vitnode/api/analytics";
import type { SQL } from "drizzle-orm";

import {
  defineAnalyticsMetric,
  defineAnalyticsReport,
  analyticsSectionKey,
  cutoffInstant,
  inFilteredSection,
  isCurrent,
  readAnalyticsRows,
  untilCutoff,
  withinPlan,
  knownValue,
  medianValue,
  ratioValue,
  recordedSum,
  unknownValue,
} from "@vitnode/api/analytics";
import { sql } from "drizzle-orm";

import { forumReport } from "@/analytics";

import { topicQuestions } from "./sources";
const BINS = ["lt_1h", "lt_4h", "lt_24h", "lt_3d", "gte_3d", "none"] as const;
type AnalyticsReportContext = AnalyticsPluginContext & { questions: SQL };

/** Counts of the topics published in one period, as they stand at the cutoff. */
export interface QuestionStats {
  answerable: number;
  answered: number;
  /** One count per `BINS`. */
  bins: number[];
  /** Median seconds to the first reply among answered topics. */
  median: null | number;
  /** Published at least 24 hours before the cutoff. */
  old: number;
  solved: number;
  topics: number;
  /** Of `old`: no reply, or the first one came later than 24 hours. */
  unanswered: number;
}

const NO_QUESTIONS: QuestionStats = {
  answerable: 0,
  answered: 0,
  bins: BINS.map(() => 0),
  median: null,
  old: 0,
  solved: 0,
  topics: 0,
  unanswered: 0,
};

export type QuestionMetrics = Record<
  "first_reply_median" | "solved_rate" | "topics" | "unanswered_24h",
  AnalyticsBreakdown["rows"][number]["cells"][string]["current"]
>;

export const questionMetrics = (stats: QuestionStats): QuestionMetrics => ({
  first_reply_median: medianValue(stats.median, stats.answered),
  solved_rate: ratioValue(stats.solved, stats.answerable),
  topics: knownValue(stats.topics),
  unanswered_24h:
    stats.old === 0 && stats.topics > 0
      ? unknownValue("immature")
      : {
          denominator: stats.old,
          numerator: stats.unanswered,
          reason: null,
          value: stats.unanswered,
        },
});

const METRICS = [
  "topics",
  "unanswered_24h",
  "first_reply_median",
  "solved_rate",
] as const;

interface QuestionRow extends Record<string, unknown> {
  bins: string;
  current: boolean;
  median: null | number;
  section: null | string;
  source: null | number;
  stats: string;
}

const HOUR = 3600;
/** Upper edges in seconds of every bin but the last two (`gte_3d`, `none`). */
const BIN_EDGES = [HOUR, 4 * HOUR, 24 * HOUR, 72 * HOUR];

const questionSources = (context: AnalyticsReportContext) =>
  context.sources.map(source => ({ questions: context.questions, source }));

/**
 * The topics of a source that pass `condition`. `offset 0` keeps Postgres from
 * folding this into the outer query, where it would look up a topic's first
 * reply again for every mention of `"firstReplyAt"`.
 */
const readOnce = (
  questions: SQL,
  source: FilteredAnalyticsSource,
  condition: SQL,
): SQL =>
  sql`(select * from ${questions} i where ${condition} and ${inFilteredSection(source)} offset 0)`;

/** `null` stands for the whole period, otherwise a section key. */
export type QuestionStatsByPeriod = Record<
  "current" | "previous",
  Map<null | string, QuestionStats>
>;

/**
 * Reads each topic's first reply once, then groups the same rows by period and
 * by section, so a median is always taken of the topics themselves.
 */
const readQuestions = async (
  context: AnalyticsReportContext,
): Promise<{
  days: Map<string, number>;
  multipleSections: boolean;
  stats: QuestionStatsByPeriod;
}> => {
  const { c, plan } = context;
  const sources = questionSources(context);
  const stats: QuestionStatsByPeriod = {
    current: new Map(),
    previous: new Map(),
  };
  const days = new Map<string, number>();
  if (sources.length === 0) return { days, multipleSections: false, stats };

  const edge = (index: number): SQL => sql.raw(String(BIN_EDGES[index]));
  const bins = [
    sql`wait < ${edge(0)}`,
    ...BIN_EDGES.slice(1).map(
      (_, index) => sql`wait >= ${edge(index)} and wait < ${edge(index + 1)}`,
    ),
    sql`wait >= ${edge(BIN_EDGES.length - 1)}`,
    sql`wait is null`,
  ];
  const measures = sql`json_build_array(count(*), count(*) filter (where old), count(*) filter (where old and (wait is null or wait > ${sql.raw(String(24 * HOUR))})), count(wait), count(*) filter (where answerable), count(*) filter (where answerable and solved))::text as stats, (percentile_cont(0.5) within group (order by wait))::float8 as median, json_build_array(${sql.join(
    bins.map(bin => sql`count(*) filter (where ${bin})`),
    sql`, `,
  )})::text as bins`;
  const cutoff = cutoffInstant(plan);
  const rows = await readAnalyticsRows<QuestionRow & { day: null | string }>(
    c,
    "questions",
    sql`with topics as materialized (${sql.join(
      sources.map(
        ({ questions, source }, index) =>
          sql`select ${sql.raw(String(index))} as source, i."publishedAt"::date as day, ${isCurrent(sql`i."publishedAt"::date`, plan)} as current, i."publishedAt" <= ${cutoff} - interval '24 hours' as old, i."sectionIds", i.answerable, i.solved, case when i."firstReplyAt" <= ${cutoff} then greatest(0, extract(epoch from i."firstReplyAt" - i."publishedAt"))::float8 end as wait from ${readOnce(questions, source, withinPlan(sql`i."publishedAt"`, plan))} i`,
      ),
      sql` union all `,
    )}) select current, null::int as source, null::text as section, null::text as day, ${measures} from topics group by current union all select current, source, section, null, ${measures} from topics cross join lateral unnest("sectionIds") as section group by current, source, section union all select null, null, null, to_char(day, 'YYYY-MM-DD'), count(*)::text, null, null from topics group by day`,
  );

  let filed = 0;
  let topics = 0;
  for (const row of rows) {
    if (row.day !== null) {
      days.set(row.day, Number(row.stats));
      topics += Number(row.stats);
      continue;
    }
    const [total, old, unanswered, answered, answerable, solved] = (
      JSON.parse(row.stats) as unknown[]
    ).map(Number);
    if (row.section !== null) filed += total;
    stats[row.current ? "current" : "previous"].set(
      row.section === null || row.source === null
        ? null
        : analyticsSectionKey(
            sources[row.source].source.registered,
            row.section,
          ),
      {
        answerable,
        answered,
        bins: (JSON.parse(row.bins) as unknown[]).map(Number),
        median: row.median,
        old,
        solved,
        topics: total,
        unanswered,
      },
    );
  }

  return { days, multipleSections: filed > topics, stats };
};

/** Topics nobody but their author has replied to, whenever they were posted. */
const readUnansweredNow = async (
  context: AnalyticsReportContext,
): Promise<number> => {
  const sources = questionSources(context);
  if (sources.length === 0) return 0;
  const { plan } = context;
  const [row] = await readAnalyticsRows<{ topics: number }>(
    context.c,
    "unanswered",
    sql`select sum(topics)::int as topics from (${sql.join(
      sources.map(
        ({ questions, source }) =>
          sql`select count(*) as topics from ${readOnce(questions, source, untilCutoff(sql`i."publishedAt"`, plan))} i where i."firstReplyAt" is null or i."firstReplyAt" > ${cutoffInstant(plan)}`,
      ),
      sql` union all `,
    )}) counted`,
  );

  return row?.topics ?? 0;
};

const allSections = (
  sources: readonly FilteredAnalyticsSource[],
): Map<string, { href: null | string; label: string }> =>
  new Map(
    sources.flatMap(({ read, registered, sectionId }) =>
      read.sections
        .filter(({ id }) => sectionId === null || id === sectionId)
        .map(
          ({ href, id, label }) =>
            [analyticsSectionKey(registered, id), { href, label }] as const,
        ),
    ),
  );

/** Every section with a topic in either period. Core sorts and pages these rows. */
export const forumSectionRows = (
  { plan, sources }: Pick<AnalyticsReportContext, "plan" | "sources">,
  stats: QuestionStatsByPeriod,
): AnalyticsBreakdown["rows"] => {
  return [...allSections(sources)].flatMap(([key, { href, label }]) => {
    const current = stats.current.get(key);
    const previous = stats.previous.get(key);
    if (!current && !previous) return [];
    const now = questionMetrics(current ?? NO_QUESTIONS);
    const before = questionMetrics(previous ?? NO_QUESTIONS);

    return [
      {
        cells: Object.fromEntries(
          METRICS.map(metric => [
            metric,
            {
              current: now[metric],
              previous: plan.previous && before[metric],
            },
          ]),
        ),
        href,
        key,
        label,
        publishedAt: null,
        source: null,
      },
    ];
  });
};

/** Forum quality, calculated from visible topics and replies at the report cutoff. */
export const forumAnalyticsReport = defineAnalyticsReport({
  ...forumReport,
  sources: ["topics"],
  filters: { section: true },
  metrics: {
    topics: defineAnalyticsMetric({ unit: "count" }),
    unanswered_24h: defineAnalyticsMetric({ unit: "count", polarity: "down" }),
    first_reply_median: defineAnalyticsMetric({
      unit: "seconds",
      polarity: "down",
    }),
    solved_rate: defineAnalyticsMetric({ unit: "ratio" }),
    unanswered_now: defineAnalyticsMetric({
      unit: "count",
      polarity: "down",
      scope: "now",
    }),
  },
  panels: [
    { type: "kpi", metrics: [...METRICS, "unanswered_now"] },
    { type: "trend", id: "topics", metrics: ["topics"] },
    { type: "distribution", id: "first_reply", metric: "first_reply_time" },
    {
      type: "breakdown",
      id: "sections",
      metrics: [...METRICS],
      marksWorse: true,
    },
  ],
  overview: ["topics", "unanswered_24h", "first_reply_median", "solved_rate"],
  read: async ctx => {
    const context = {
      ...ctx,
      questions: await topicQuestions(ctx.c, ctx.viewer),
    };
    const { plan } = ctx;
    if (ctx.tableOnly)
      return {
        rows: forumSectionRows(context, (await readQuestions(context)).stats),
      };
    const [{ days, multipleSections, stats }, unanswered] = await Promise.all([
      readQuestions(context),
      readUnansweredNow(context),
    ]);
    const current = stats.current.get(null) ?? NO_QUESTIONS;
    const now = questionMetrics(current);
    const before = questionMetrics(stats.previous.get(null) ?? NO_QUESTIONS);
    const period =
      (id: keyof QuestionMetrics): RangeValue =>
      ({ start }) =>
        start === plan.range.start ? now[id] : before[id];
    return {
      values: {
        topics: recordedSum(days),
        unanswered_24h: period("unanswered_24h"),
        first_reply_median: period("first_reply_median"),
        solved_rate: period("solved_rate"),
        unanswered_now: () => knownValue(unanswered),
      },
      distributions: {
        first_reply: BINS.map((id, index) => ({
          id,
          count: current.bins[index],
        })),
      },
      rows: forumSectionRows(context, stats),
      notices: multipleSections ? ["multiple_sections"] : [],
    };
  },
});
