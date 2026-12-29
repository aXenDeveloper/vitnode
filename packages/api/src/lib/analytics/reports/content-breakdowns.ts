/** The content tables: one row per type, per section and per ranked item. */
import type {
  AnalyticsBreakdown,
  AnalyticsBreakdownId,
  AnalyticsMetricId,
} from "../contract";
import type {
  ContentCounts,
  ItemRanking,
  PeriodCount,
  RankedItem,
} from "./content-counts";
import type {
  AnalyticsReportContext,
  FilteredAnalyticsSource,
} from "./context";

import { ANALYTICS_PAGE_SIZE } from "../contract";
import { analyticsSectionKey } from "../sources";
import { chunkItems, RANKED_COLUMNS, readRankedItems } from "./content-counts";
import {
  analyticsMetric,
  collectionReason,
  knownValue,
  sortBreakdownRows,
  sumDays,
  unknownValue,
} from "./values";

type Row = AnalyticsBreakdown["rows"][number];
type Cell = Row["cells"][string];

/** A breakdown that comes whole, sorted by its first column. */
const wholeBreakdown = (
  id: AnalyticsBreakdownId,
  columns: readonly AnalyticsMetricId[],
  rows: readonly Row[],
): AnalyticsBreakdown => ({
  columns: columns.map(analyticsMetric),
  id,
  order: "desc",
  page: 1,
  pageSize: Math.max(1, rows.length),
  rows: sortBreakdownRows(rows, columns[0], "desc"),
  sort: columns[0],
  total: rows.length,
});

/** Cells of recorded counts, and of views, which are unknown on missing days. */
export const contentCells = ({
  coverage,
  plan: { previous, range },
}: Pick<AnalyticsReportContext, "coverage" | "plan">) => {
  const views = collectionReason(coverage, "content_views", range);
  const viewsBefore =
    previous && collectionReason(coverage, "content_views", previous);

  return {
    recorded: (count: PeriodCount): Cell => ({
      current: knownValue(count.current),
      previous: previous && knownValue(count.previous),
    }),
    views: (count: PeriodCount): Cell => ({
      current: views ? unknownValue(views) : knownValue(count.current),
      previous:
        previous &&
        (viewsBefore ? unknownValue(viewsBefore) : knownValue(count.previous)),
    }),
  };
};

const NOTHING: PeriodCount = { current: 0, previous: 0 };

const add = (a: PeriodCount, b: PeriodCount): PeriodCount => ({
  current: a.current + b.current,
  previous: a.previous + b.previous,
});

export const typesBreakdown = (
  context: AnalyticsReportContext,
  counts: {
    publications: ContentCounts;
    reactions?: ContentCounts;
    views: ContentCounts;
  },
): AnalyticsBreakdown => {
  const { plan, sources } = context;
  const cells = contentCells(context);
  const totalOf = (
    source: FilteredAnalyticsSource,
    from: ContentCounts,
  ): PeriodCount => {
    const days = from.sources.get(source.key) ?? new Map<string, number>();

    return {
      current: sumDays(days, plan.range),
      previous: plan.previous ? sumDays(days, plan.previous) : 0,
    };
  };

  return wholeBreakdown(
    "types",
    counts.reactions
      ? ["publications", "views", "reactions"]
      : ["publications", "views"],
    sources.map(source => ({
      cells: {
        publications: cells.recorded(totalOf(source, counts.publications)),
        ...(source.views
          ? { views: cells.views(totalOf(source, counts.views)) }
          : {}),
        ...(counts.reactions && source.reactions
          ? { reactions: cells.recorded(totalOf(source, counts.reactions)) }
          : {}),
      },
      href: null,
      key: source.key,
      label: null,
      publishedAt: null,
      source: source.key,
    })),
  );
};

/** One row per section something happened in; sources that share it add up. */
export const sectionsBreakdown = (
  context: Pick<AnalyticsReportContext, "coverage" | "plan" | "sources">,
  counts: {
    publications: ContentCounts;
    reactions: ContentCounts;
    views: ContentCounts;
  },
): AnalyticsBreakdown => {
  const cells = contentCells(context);
  const rows = new Map<
    string,
    Pick<Row, "href" | "label"> & {
      reactions: PeriodCount;
      replies: PeriodCount;
      roots: PeriodCount;
      views: PeriodCount;
    }
  >();
  for (const source of context.sources) {
    for (const section of source.read.sections) {
      const key = analyticsSectionKey(source.registered, section.id);
      if (source.sectionId !== null && source.sectionId !== section.id) {
        continue;
      }
      const row = rows.get(key) ?? {
        href: section.href,
        label: section.label,
        reactions: NOTHING,
        replies: NOTHING,
        roots: NOTHING,
        views: NOTHING,
      };
      const of = (from: ContentCounts) =>
        from.sections.get(source.key)?.get(key) ?? NOTHING;
      const published = source.kind === "root" ? "roots" : "replies";
      rows.set(key, {
        ...row,
        [published]: add(row[published], of(counts.publications)),
        reactions: add(row.reactions, of(counts.reactions)),
        views: add(row.views, of(counts.views)),
      });
    }
  }

  return wholeBreakdown(
    "sections",
    ["roots", "replies", "views", "reactions"],
    [...rows]
      .filter(([, row]) =>
        [row.roots, row.replies, row.views, row.reactions].some(
          ({ current, previous }) => current + previous > 0,
        ),
      )
      .map(([key, { href, label, reactions, replies, roots, views }]) => ({
        cells: {
          reactions: cells.recorded(reactions),
          replies: cells.recorded(replies),
          roots: cells.recorded(roots),
          views: cells.views(views),
        },
        href,
        key,
        label,
        publishedAt: null,
        source: null,
      })),
  );
};

/** Rows of ranked items, with titles and links read in one batch per source. */
export const itemRows = async (
  context: AnalyticsReportContext,
  items: readonly RankedItem[],
): Promise<Row[]> => {
  const cells = contentCells(context);
  const labels = new Map(
    await Promise.all(
      context.sources.map(
        async source =>
          [
            source.key,
            await source.describe(
              items
                .filter(item => item.source.key === source.key)
                .map(item => item.id),
            ),
          ] as const,
      ),
    ),
  );

  return items.map(({ id, publishedAt, reactions, source, views }) => {
    const label = labels.get(source.key)?.get(id);

    return {
      cells: {
        ...(source.views ? { views: cells.views(views) } : {}),
        ...(source.reactions ? { reactions: cells.recorded(reactions) } : {}),
      },
      href: label?.href ?? null,
      key: `${source.key}:${id}`,
      label: label?.title ?? null,
      publishedAt,
      source: source.key,
    };
  });
};

/** The first page of a ranking that is read whole anyway. */
const firstRankedItems = async (
  context: AnalyticsReportContext,
  readRanking: () => Promise<ItemRanking>,
): Promise<{ items: RankedItem[]; total: number }> => {
  const { chunks, total } = await readRanking();

  return {
    items: chunkItems(context, chunks.at(0) ?? "[]").slice(
      0,
      ANALYTICS_PAGE_SIZE,
    ),
    total,
  };
};

export const itemsBreakdown = async (
  context: AnalyticsReportContext,
  page: number,
): Promise<AnalyticsBreakdown> => {
  const { items, total } = context.ranking
    ? await firstRankedItems(context, context.ranking)
    : await readRankedItems(context, {
        limit: ANALYTICS_PAGE_SIZE,
        offset: (page - 1) * ANALYTICS_PAGE_SIZE,
      });

  return {
    columns: RANKED_COLUMNS.map(analyticsMetric),
    id: "items",
    order: context.plan.order,
    page,
    pageSize: ANALYTICS_PAGE_SIZE,
    rows: await itemRows(context, items),
    sort: context.plan.sort ?? "views",
    total,
  };
};
