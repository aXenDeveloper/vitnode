import type {
  AnalyticsPluginReport,
  AnalyticsCapabilities,
  AnalyticsMetricId,
  AnalyticsReportId,
} from "@vitnode/api/lib/analytics/contract";
import type {
  AnalyticsGrain,
  AnalyticsPreset,
} from "@vitnode/api/lib/analytics/range";

import {
  ANALYTICS_DEFAULT_PRESET,
  ANALYTICS_MAX_DAYS,
  countAnalyticsDays,
  isAnalyticsDay,
  isAnalyticsGrain,
  isAnalyticsPreset,
} from "@vitnode/api/lib/analytics/range";

import { asSearchValue } from "@/lib/table-params";

export const ANALYTICS_PATH = "/admin/core/analytics";

/** The charts the Overview switches between, by chart id. */
export const ANALYTICS_OVERVIEW_CHARTS = [
  "active",
  "registrations",
  "publications",
  "views",
] as const;

export type AnalyticsOverviewChart = (typeof ANALYTICS_OVERVIEW_CHARTS)[number];

/** A report's URL. Only what differs from the defaults is written. */
export interface AnalyticsSearch {
  compare?: "none";
  from?: string;
  grain?: AnalyticsGrain;
  metric?: AnalyticsOverviewChart;
  order?: "asc";
  page?: number;
  range?: AnalyticsPreset;
  section?: string;
  summary?: string;
  sort?: AnalyticsMetricId;
  to?: string;
  type?: string;
}

/**
 * Which params each report's URL takes. The first sort is the default, so it
 * is never written. Mirrors `ANALYTICS_REPORT_FILTERS` and
 * `ANALYTICS_PAGED_BREAKDOWN` in the API contract, which is too heavy for the
 * route table to import; a test keeps them equal.
 */
export const ANALYTICS_ROUTE_PARAMS: Record<
  AnalyticsReportId,
  {
    grain: boolean;
    section: boolean;
    sorts: readonly AnalyticsMetricId[];
    type: boolean;
  }
> = {
  content: {
    grain: true,
    section: true,
    sorts: ["views", "reactions"],
    type: true,
  },
  members: { grain: true, section: false, sorts: [], type: false },
  moderation: { grain: true, section: false, sorts: [], type: false },
  overview: { grain: true, section: false, sorts: [], type: false },
  retention: { grain: false, section: false, sorts: [], type: false },
};

/** `{pluginId}:{id}`, as the API's own `type` and `section` filters. */
const FILTER_KEY = /^@?[\w./-]+:[\w.-]+$/;
const MAX_FILTER_LENGTH = 160;

const readFilterKey = (value: unknown): string | undefined => {
  const key = asSearchValue(value);

  return key && key.length <= MAX_FILTER_LENGTH && FILTER_KEY.test(key)
    ? key
    : undefined;
};

const readRange = (
  input: Record<string, unknown>,
): Pick<AnalyticsSearch, "from" | "range" | "to"> => {
  const from = asSearchValue(input.from);
  const to = asSearchValue(input.to);
  if (isAnalyticsDay(from) && isAnalyticsDay(to)) {
    const [start, end] = from <= to ? [from, to] : [to, from];
    if (countAnalyticsDays({ end, start }) <= ANALYTICS_MAX_DAYS) {
      return { from: start, to: end };
    }
  }
  const range = asSearchValue(input.range);

  return isAnalyticsPreset(range) && range !== ANALYTICS_DEFAULT_PRESET
    ? { range }
    : {};
};

/** The search params of one report, with everything unknown to it dropped. */
export const normalizeAnalyticsSearch =
  (report: AnalyticsReportId, plugin?: AnalyticsPluginReport) =>
  (input: AnalyticsSearch | Record<string, unknown>): AnalyticsSearch => {
    const raw = input as Record<string, unknown>;
    // Route validation precedes capabilities. The loader then checks the exact columns.
    const dynamic = !Object.hasOwn(ANALYTICS_ROUTE_PARAMS, report);
    const takes =
      plugin?.filters ??
      (dynamic
        ? { grain: true, section: true, type: true, sorts: [] }
        : ANALYTICS_ROUTE_PARAMS[report]);
    const range = readRange(raw);
    const grain = asSearchValue(raw.grain);
    const type = takes.type ? readFilterKey(raw.type) : undefined;
    const section = takes.section ? readFilterKey(raw.section) : undefined;
    const pending = dynamic && !plugin;
    const sort =
      pending &&
      typeof raw.sort === "string" &&
      /^[a-z][a-z0-9_-]{0,119}$/.test(raw.sort)
        ? raw.sort
        : takes.sorts.find(metric => metric === raw.sort);
    const page = Number(asSearchValue(raw.page));
    const metric = ANALYTICS_OVERVIEW_CHARTS.find(id => id === raw.metric);

    return {
      ...range,
      ...(report === "overview" &&
      typeof raw.summary === "string" &&
      /^[a-z][a-z0-9_-]{0,119}$/.test(raw.summary)
        ? { summary: raw.summary }
        : {}),
      ...(raw.compare === "none" ? { compare: "none" as const } : {}),
      ...(takes.grain && isAnalyticsGrain(grain) ? { grain } : {}),
      ...(type ? { type } : {}),
      ...(section ? { section } : {}),
      ...(sort && sort !== takes.sorts[0] ? { sort } : {}),
      ...((pending || takes.sorts.length > 0) && raw.order === "asc"
        ? { order: "asc" as const }
        : {}),
      ...((pending || takes.sorts.length > 0) &&
      Number.isSafeInteger(page) &&
      page > 1
        ? { page }
        : {}),
      ...(report === "overview" &&
      metric &&
      metric !== ANALYTICS_OVERVIEW_CHARTS[0]
        ? { metric }
        : {}),
    };
  };

const PARAMS = [
  "compare",
  "from",
  "grain",
  "metric",
  "order",
  "page",
  "range",
  "section",
  "sort",
  "summary",
  "to",
  "type",
] as const satisfies (keyof AnalyticsSearch)[];

/** Whether two URLs ask for the same report, whatever else is in them. */
export const isSameAnalyticsSearch = (
  a: AnalyticsSearch,
  b: AnalyticsSearch,
): boolean => PARAMS.every(param => a[param] === b[param]);

/** What a link from one report to another keeps: the period, not its filters. */
export const sharedAnalyticsSearch = ({
  compare,
  from,
  grain,
  range,
  to,
}: AnalyticsSearch): AnalyticsSearch => ({
  ...(range ? { range } : {}),
  ...(from && to ? { from, to } : {}),
  ...(compare ? { compare } : {}),
  ...(grain ? { grain } : {}),
});

/**
 * `search` without a type or section this admin can no longer filter by: its
 * plugin is gone, its section was deleted or their access changed. The same
 * object when nothing is stale.
 */
export const dropStaleAnalyticsFilters = (
  search: AnalyticsSearch,
  { sources }: Pick<AnalyticsCapabilities, "sources">,
): AnalyticsSearch => {
  const typeGone =
    search.type !== undefined &&
    !sources.some(source => source.key === search.type);
  const sectionGone =
    search.section !== undefined &&
    !sources.some(
      source =>
        (typeGone || !search.type || source.key === search.type) &&
        source.sections.some(section => section.key === search.section),
    );
  if (!typeGone && !sectionGone) return search;
  const { page: _page, section, type, ...rest } = search;

  return {
    ...rest,
    ...(type && !typeGone ? { type } : {}),
    ...(section && !sectionGone ? { section } : {}),
  };
};
