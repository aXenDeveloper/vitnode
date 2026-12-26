/**
 * Publications, views and reactions of the authorized sources: each one query
 * whatever the number of sources, sections or days.
 */
import type { SQL } from "drizzle-orm";

import { sql } from "drizzle-orm";

import type { AnalyticsMetricId } from "../contract";
import type { AnalyticsDayRange } from "../range";
import type {
  AnalyticsReportContext,
  FilteredAnalyticsSource,
} from "./context";
import type { AnalyticsPlan } from "./plan";

import { analyticsSectionKey } from "../sources";
import {
  cutoffInstant,
  firstPlanDay,
  inFilteredSection,
  isCurrent,
  joinItems,
  readAnalyticsRows,
  withinDays,
  withinInstants,
  withinPlan,
} from "./context";

type CountContext = Pick<AnalyticsReportContext, "c" | "plan" | "sources">;

export interface PeriodCount {
  current: number;
  previous: number;
}

export interface ContentCounts {
  /** Whether an item was filed in more than one section. */
  multipleSections: boolean;
  /** Source key -> section key -> count. An item counts in each of its sections. */
  sections: Map<string, Map<string, PeriodCount>>;
  /** Source key -> day -> count. An item counts once. */
  sources: Map<string, Map<string, number>>;
}

interface CountRow extends Record<string, unknown> {
  current: boolean;
  day: null | string;
  sections: null | string;
  source: number;
  total: number;
}

const unionAll = (parts: readonly SQL[]): SQL =>
  sql.join([...parts], sql` union all `);

export const toContentCounts = (
  sources: readonly Pick<FilteredAnalyticsSource, "key" | "registered">[],
  rows: readonly CountRow[],
): ContentCounts => {
  const counts: ContentCounts = {
    multipleSections: false,
    sections: new Map(sources.map(({ key }) => [key, new Map()])),
    sources: new Map(sources.map(({ key }) => [key, new Map()])),
  };
  for (const row of rows) {
    const { key, registered } = sources[row.source];
    const total = row.total;
    if (row.day !== null) {
      const days = counts.sources.get(key);
      days?.set(row.day, (days.get(row.day) ?? 0) + total);
      continue;
    }
    const ids = JSON.parse(row.sections ?? "[]") as string[];
    if (ids.length > 1) counts.multipleSections = true;
    const sections = counts.sections.get(key);
    for (const id of new Set(ids)) {
      const sectionKey = analyticsSectionKey(registered, id);
      const count = sections?.get(sectionKey) ?? { current: 0, previous: 0 };
      count[row.current ? "current" : "previous"] += total;
      sections?.set(sectionKey, count);
    }
  }

  return counts;
};

/**
 * `facts` carry `day`, `"sectionIds"` and `amount`, one select per source. Each
 * is added up by day and section on its own first: that leaves a few thousand
 * groups to hash instead of every fact to sort.
 */
const countContent = async (
  { c, plan }: CountContext,
  name: string,
  sources: readonly FilteredAnalyticsSource[],
  facts: (source: FilteredAnalyticsSource) => SQL,
  { sections }: { sections: boolean },
): Promise<ContentCounts> => {
  if (sources.length === 0) return toContentCounts(sources, []);
  const sectionIds = sections ? sql`"sectionIds"` : sql`null::text[]`;
  const perSource = sources.map(
    (source, index) =>
      sql`select ${sql.raw(String(index))} as source, day, ${sectionIds} as "sectionIds", sum(amount)::float8 as amount from (${facts(source)}) facts group by day${sections ? sql`, "sectionIds"` : sql``}`,
  );
  const rows = await readAnalyticsRows<CountRow>(
    c,
    name,
    sql`select source, current, to_char(day, 'YYYY-MM-DD') as day, ${sections ? sql`to_json("sectionIds")::text` : sql`null::text`} as sections, sum(amount)::float8 as total from (select source, day, ${isCurrent(sql`day`, plan)} as current, "sectionIds", amount from (${unionAll(perSource)}) counted) dated group by grouping sets ((source, current, day)${sections ? sql`, (source, current, "sectionIds")` : sql``})`,
  );

  return toContentCounts(sources, rows);
};

export const readPublications = async (
  context: CountContext,
  options: { sections: boolean },
): Promise<ContentCounts> =>
  await countContent(
    context,
    "publications",
    context.sources,
    source =>
      sql`select i."publishedAt"::date as day, i."sectionIds", 1 as amount from ${source.read.items} i where ${withinPlan(sql`i."publishedAt"`, context.plan)} and ${inFilteredSection(source)}`,
    options,
  );

const bothPeriods = (plan: AnalyticsPlan): AnalyticsDayRange => ({
  end: plan.range.end,
  start: firstPlanDay(plan),
});

/** Accepted views per item and day. */
const viewFacts = (
  source: FilteredAnalyticsSource,
  days: AnalyticsDayRange,
): SQL =>
  sql`core_analytics_content_views v where v."contentTypeId" = ${source.contentTypeId} and ${withinDays(sql`v.day`, days)}`;

/** Reactions still there, by when they were given. */
const reactionFacts = (
  source: FilteredAnalyticsSource,
  plan: AnalyticsPlan,
  days: AnalyticsDayRange,
): SQL =>
  sql`core_reactions_entries r where r."pluginId" = ${source.pluginId} and r."targetType" = ${source.contentTypeId} and ${withinInstants(sql`r."createdAt"`, days, plan)}`;

/**
 * Facts and items are matched as text here: there are far more dated rows than
 * items, so it is cheaper to write out every item's id once than to parse the
 * id of every row.
 */
export const readViews = async (
  context: CountContext,
  options: { sections: boolean },
): Promise<ContentCounts> =>
  await countContent(
    context,
    "views",
    context.sources.filter(source => source.views),
    source =>
      sql`select f.day, i."sectionIds", f.amount from (select v."itemId", v.day, v.count as amount from ${viewFacts(source, bothPeriods(context.plan))}) f join ${source.read.items} i on i."itemId"::text = f."itemId" and ${inFilteredSection(source)}`,
    options,
  );

export const readReactions = async (
  context: CountContext,
  options: { sections: boolean },
): Promise<ContentCounts> =>
  await countContent(
    context,
    "reactions",
    context.sources.filter(source => source.reactions),
    source =>
      sql`select f.day, i."sectionIds", 1 as amount from (select r."targetId" as "itemId", r."createdAt"::date as day from ${reactionFacts(source, context.plan, bothPeriods(context.plan))}) f join ${source.read.items} i on i."itemId"::text = f."itemId" and ${inFilteredSection(source)}`,
    options,
  );

export interface ContributorCounts {
  /** First day of a calendar bucket -> members, per period. */
  buckets: { current: Map<string, number>; previous: Map<string, number> };
  current: number;
  previous: number;
}

/** Distinct authors of what was published, per period and per chart bucket. */
export const readContributors = async ({
  c,
  plan,
  sources,
}: AnalyticsReportContext): Promise<ContributorCounts> => {
  const counts: ContributorCounts = {
    buckets: { current: new Map(), previous: new Map() },
    current: 0,
    previous: 0,
  };
  if (sources.length === 0) return counts;

  const rows = await readAnalyticsRows<{
    bucket: null | string;
    current: boolean;
    members: number;
  }>(
    c,
    "contributors",
    sql`with authors as (select ${isCurrent(sql`"publishedAt"::date`, plan)} as current, date_trunc(${sql.raw(`'${plan.grain}'`)}, "publishedAt")::date as bucket, unnest("authorIds") as author from (${unionAll(
      sources.map(
        source =>
          sql`select i."publishedAt", i."authorIds" from ${source.read.items} i where ${withinPlan(sql`i."publishedAt"`, plan)} and ${inFilteredSection(source)}`,
      ),
    )}) items group by 1, 2, 3) select current, to_char(bucket, 'YYYY-MM-DD') as bucket, members from (select current, bucket, count(*)::int as members from authors group by 1, 2) counted union all select current, null, count(*)::int from (select distinct current, author from authors) distinct_authors group by 1`,
  );
  for (const { bucket, current, members } of rows) {
    const period = current ? "current" : "previous";
    if (bucket === null) counts[period] = members;
    else counts.buckets[period].set(bucket, members);
  }

  return counts;
};

export interface RankedItem {
  id: string;
  publishedAt: string;
  reactions: PeriodCount;
  source: FilteredAnalyticsSource;
  views: PeriodCount;
}

interface RankedRow extends Record<string, unknown> {
  id: string;
  publishedAt: string;
  reactions: number;
  reactionsBefore: number;
  source: number;
  total: number;
  views: number;
  viewsBefore: number;
}

/** What the ranking is made of; a row names its source by the index in here. */
const rankedSources = ({
  sources,
}: Pick<AnalyticsReportContext, "sources">): FilteredAnalyticsSource[] =>
  sources.filter(
    source => source.kind === "root" && (source.reactions || source.views),
  );

/**
 * Root items that were viewed or reacted to in the selected period, whenever
 * they were published. Facts are added up per item before the join, so an item
 * is looked up once. The counts of the period before are only in `columns`:
 * they never decide the order, so they are looked up for the rows that are
 * returned instead of being added up for every item. Null when there is
 * nothing to rank.
 */
const rankedItemsQuery = (
  context: AnalyticsReportContext,
): {
  columns: SQL;
  orderBy: SQL;
  rows: SQL;
  sources: FilteredAnalyticsSource[];
} | null => {
  const { plan } = context;
  const sources = rankedSources(context);
  if (sources.length === 0) return null;

  const perSource = sources.map((source, index) => {
    const facts: SQL[] = [];
    if (source.views) {
      facts.push(
        sql`select v."itemId", sum(v.count) as views, 0 as reactions from ${viewFacts(source, plan.range)} group by 1`,
      );
    }
    if (source.reactions) {
      facts.push(
        sql`select r."targetId" as "itemId", 0 as views, count(*) as reactions from ${reactionFacts(source, plan, plan.range)} group by 1`,
      );
    }

    return sql`select ${sql.raw(String(index))} as source, i."itemId"::text as id, i."publishedAt", f.views, f.reactions from (select "itemId", sum(views)::float8 as views, sum(reactions)::float8 as reactions from (${unionAll(facts)}) facts group by "itemId") f ${joinItems(source, sql`f."itemId"`)} where i."publishedAt" <= ${cutoffInstant(plan)}`;
  });

  const { previous } = plan;
  const before = (count: (source: FilteredAnalyticsSource) => null | SQL) => {
    const cases = sources.flatMap((source, index) => {
      const counted = count(source);

      return counted
        ? [sql`when ${sql.raw(String(index))} then (${counted})`]
        : [];
    });

    return cases.length > 0
      ? sql`coalesce(case ranked.source ${sql.join(cases, sql` `)} end, 0)::float8`
      : sql`0::float8`;
  };
  const viewsBefore = before(source =>
    previous && source.views
      ? sql`select sum(v.count) from ${viewFacts(source, previous)} and v."itemId" = ranked.id`
      : null,
  );
  const reactionsBefore = before(source =>
    previous && source.reactions
      ? sql`select count(*) from ${reactionFacts(source, plan, previous)} and r."targetId" = ranked.id`
      : null,
  );

  const direction = sql.raw(plan.order === "asc" ? "asc" : "desc");
  const [first, second] =
    plan.sort === "reactions" ? ["reactions", "views"] : ["views", "reactions"];

  return {
    columns: sql`source, id, to_char("publishedAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "publishedAt", views, ${viewsBefore} as "viewsBefore", reactions, ${reactionsBefore} as "reactionsBefore"`,
    // Qualified: bare names would mean the output columns, a text date too.
    orderBy: sql`ranked.${sql.identifier(first)} ${direction}, ranked.${sql.identifier(second)} desc, ranked."publishedAt" desc, ranked.source, ranked.id`,
    rows: unionAll(perSource),
    sources,
  };
};

const toRankedItems = (
  sources: readonly FilteredAnalyticsSource[],
  rows: readonly RankedRow[],
): RankedItem[] =>
  rows.map(row => ({
    id: row.id,
    publishedAt: row.publishedAt,
    reactions: {
      current: row.reactions,
      previous: row.reactionsBefore,
    },
    source: sources[row.source],
    views: { current: row.views, previous: row.viewsBefore },
  }));

/** One page of the ranking and how many items it has in all. */
export const readRankedItems = async (
  context: AnalyticsReportContext,
  { limit, offset }: { limit: number; offset: number },
): Promise<{ items: RankedItem[]; total: number }> => {
  const query = rankedItemsQuery(context);
  if (!query) return { items: [], total: 0 };
  const { columns, orderBy, rows, sources } = query;

  const page = await readAnalyticsRows<RankedRow>(
    context.c,
    "items",
    sql`with ranked as materialized (${rows}), page as (select * from ranked order by ${orderBy} limit ${limit}::int offset ${offset}::int) select ${columns}, (select count(*) from ranked)::int as total from page ranked order by ${orderBy}`,
  );
  if (page.length === 0 && offset > 0) {
    const [count] = await readAnalyticsRows<{ total: number }>(
      context.c,
      "items-total",
      sql`select count(*)::int as total from (${rows}) ranked`,
    );

    return { items: [], total: count?.total ?? 0 };
  }

  return {
    items: toRankedItems(sources, page),
    total: page[0]?.total ?? 0,
  };
};

/** Items in one chunk of an `ItemRanking`. */
const RANKING_CHUNK = 500;

/**
 * Every ranked item, from one read. An export may hold all of a site's items
 * while somebody downloads slowly, so they stay JSON text, some 70 bytes each,
 * until a chunk is written; as objects they would take several times that.
 */
export interface ItemRanking {
  chunks: string[];
  total: number;
}

type ChunkedItem = [
  source: number,
  id: string,
  publishedAt: string,
  views: number,
  viewsBefore: number,
  reactions: number,
  reactionsBefore: number,
];

export const readItemRanking = async (
  context: AnalyticsReportContext,
): Promise<ItemRanking> => {
  const query = rankedItemsQuery(context);
  if (!query) return { chunks: [], total: 0 };
  const { columns, orderBy, rows } = query;

  const chunks = await readAnalyticsRows<{ items: string; size: number }>(
    context.c,
    "item-ranking",
    sql`with ranked as materialized (${rows}), placed as (select ${columns}, row_number() over (order by ${orderBy}) - 1 as place from ranked) select json_agg(json_build_array(source, id, "publishedAt", views, "viewsBefore", reactions, "reactionsBefore") order by place)::text as items, count(*)::int as size from placed group by place / ${sql.raw(String(RANKING_CHUNK))} order by min(place)`,
  );

  return {
    chunks: chunks.map(({ items }) => items),
    total: chunks.reduce((total, { size }) => total + size, 0),
  };
};

/** The items of one chunk of `readItemRanking`. */
export const chunkItems = (
  context: Pick<AnalyticsReportContext, "sources">,
  chunk: string,
): RankedItem[] => {
  const sources = rankedSources(context);

  return (JSON.parse(chunk) as ChunkedItem[]).map(
    ([source, id, publishedAt, views, viewsBefore, reactions, before]) => ({
      id,
      publishedAt,
      reactions: { current: reactions, previous: before },
      source: sources[source],
      views: { current: views, previous: viewsBefore },
    }),
  );
};

/** The metric a paged column reads from an item. */
export const RANKED_COLUMNS = [
  "views",
  "reactions",
] as const satisfies readonly AnalyticsMetricId[];
