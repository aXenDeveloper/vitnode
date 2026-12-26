import type { AdminStaffPermissionRef } from "../staff-permissions";
import type {
  AnalyticsBreakdown,
  AnalyticsDistribution,
  AnalyticsPanelDefinition,
  AnalyticsPluginReport,
  AnalyticsPolarity,
  AnalyticsUnit,
} from "./contract";
import type {
  AnalyticsReportContext,
  AnalyticsReportBody,
} from "./reports/context";
import type { RangeValue } from "./reports/values";
import type { RegisteredAnalyticsSource } from "./sources";

import {
  ANALYTICS_REPORTS,
  zodAnalyticsBreakdown,
  zodAnalyticsChart,
  zodAnalyticsDistribution,
  zodAnalyticsId,
  zodAnalyticsKpi,
  zodAnalyticsPluginReport,
} from "./contract";
import { analyticsReportPath } from "./identity";
import {
  bucketSeries,
  nowKpi,
  periodKpi,
  reportChart,
  sortBreakdownRows,
} from "./reports/values";
import { AnalyticsRegistryError, analyticsSourceKey } from "./sources";

/** Only authorized sources of this plugin, with the applied date and section filters. */
export type AnalyticsPluginContext = Pick<
  AnalyticsReportContext,
  "c" | "plan" | "sources" | "restricted" | "coverage"
> & {
  /** A paging request only needs rows, so expensive independent totals can be skipped. */
  tableOnly: boolean;
  /** Apply visibility rules before aggregating plugin-owned rows. */
  viewer: AnalyticsReportContext["access"]["viewer"];
};

/** Metric metadata and an optional independent reader. */
export interface AnalyticsMetricDefinition {
  /** How to format each value. */
  unit: AnalyticsUnit;
  /** Which direction indicates improvement. Defaults to up. */
  polarity?: AnalyticsPolarity;
  /** Live snapshots have no previous period and cannot be charted. */
  scope?: "now" | "period";
  /** Read both periods once, then return a synchronous evaluator per interval. */
  read?: (context: AnalyticsPluginContext) => Promise<RangeValue>;
}

/** Define a reusable metric. Omit read when the report batches its metrics. */
export const defineAnalyticsMetric = (
  metric: AnalyticsMetricDefinition,
): AnalyticsMetricDefinition => metric;

type Panel<K extends string> =
  | Exclude<AnalyticsPanelDefinition, { metrics: string[] }>
  | (Extract<AnalyticsPanelDefinition, { metrics: string[] }> & {
      metrics: readonly K[];
    });

interface AnalyticsReportRead<K extends string> {
  /** Evaluators for KPIs and trends, calculated from one batch of data. */
  values?: Partial<Record<K, RangeValue>>;
  /** All authorized rows of the single ranked table, before sorting or paging. */
  rows?: AnalyticsBreakdown["rows"];
  /** Counts by panel id. Core sums the bins. */
  distributions?: Record<string, AnalyticsDistribution["bins"]>;
  /** Collected series the report relies on. */
  collected?: AnalyticsReportBody["collected"];
  /** Explanations for restricted or overlapping data. */
  notices?: AnalyticsReportBody["notices"];
}

/** One plugin report. Labels live at <plugin>.analytics.<id> in plugin messages. */
export interface AnalyticsReportDefinition<K extends string = string> {
  /** Stable local identifier. */
  id: string;
  /** Optional globally unique URL segment for an existing public link. */
  path?: string;
  /** Extra AdminCP permission, required for reports without sources. */
  permission?: AdminStaffPermissionRef;
  /** Local source ids. The administrator must have access to every one. */
  sources?: readonly string[];
  /** Allowed content filters. */
  filters?: { section?: boolean; type?: boolean };
  /** Local metric identifiers shared by all panels. */
  metrics: Record<K, AnalyticsMetricDefinition>;
  /** Panels in display order. One ranked table per report. */
  panels: readonly Panel<NoInfer<K>>[];
  /** KPI ids to offer as an optional Overview summary. */
  overview?: readonly NoInfer<K>[];
  /** Batch read for multiple metrics, distributions or the ranked table. */
  read?: (
    context: AnalyticsPluginContext,
  ) => Promise<AnalyticsReportRead<NoInfer<K>>>;
}

/**
 * Register with buildApiPlugin's analytics.reports. Reads run only when opened.
 * @example
 * defineAnalyticsReport({
 *   id: "orders", permission: staffPermissions.admin.orders.canView,
 *   metrics: { orders: defineAnalyticsMetric({unit: "count", read: readOrders}) },
 *   panels: [{type: "kpi", metrics: ["orders"]}],
 * })
 */
export const defineAnalyticsReport = <K extends string>(
  definition: AnalyticsReportDefinition<K>,
): AnalyticsReportDefinition<K> => definition;

export interface RegisteredAnalyticsReport {
  definition: AnalyticsReportDefinition;
  info: AnalyticsPluginReport;
  pluginId: string;
}

/** Validate references once and project only serializable UI metadata. */
export const registerAnalyticsReports = (
  reports: readonly {
    definition: AnalyticsReportDefinition;
    pluginId: string;
  }[],
  sources: readonly RegisteredAnalyticsSource[],
): RegisteredAnalyticsReport[] => {
  const paths = new Set<string>([
    ...ANALYTICS_REPORTS,
    "capabilities",
    "constructor",
  ]);
  const keys = new Set<string>();
  const available = new Set(sources.map(analyticsSourceKey));
  return reports.map(({ definition, pluginId }) => {
    const { metrics, panels, permission, overview = [] } = definition;
    const id = analyticsReportPath(pluginId, definition);
    const key = `${pluginId}:${definition.id}`;
    const fail = (reason: string): never => {
      throw new AnalyticsRegistryError(`Analytics report "${key}": ${reason}.`);
    };
    if (
      paths.has(id) ||
      keys.has(key) ||
      !zodAnalyticsId.safeParse(definition.id).success
    )
      fail("invalid or duplicate report id or path");
    paths.add(id);
    keys.add(key);
    const sourceKeys = (definition.sources ?? []).map(
      local => `${pluginId}:${local}`,
    );
    if (sourceKeys.some(source => !available.has(source)))
      fail("unknown source");
    if (
      !sourceKeys.length &&
      (!permission || definition.filters?.section || definition.filters?.type)
    )
      fail(
        "reports without sources require a permission and cannot filter content",
      );
    const table = panels.find(panel => panel.type === "breakdown");
    const info = zodAnalyticsPluginReport.parse({
      id,
      namespace: `${pluginId}.analytics.${definition.id}`,
      sourceKeys,
      panels,
      overview,
      metrics: Object.keys(metrics),
      filters: {
        grain: panels.some(panel => panel.type === "trend"),
        section: !!definition.filters?.section,
        type: !!definition.filters?.type,
        sorts: table?.metrics ?? [],
      },
    });
    if (
      !definition.read &&
      info.panels.some(
        panel => panel.type === "breakdown" || panel.type === "distribution",
      )
    )
      fail("tables and distributions require a batch reader");
    const ids = new Set<string>();
    for (const panel of info.panels) {
      const name = panel.type === "kpi" ? "kpi" : panel.id;
      if (
        ids.has(name) ||
        name === "items" ||
        name === "types" ||
        name === "constructor"
      )
        fail("reserved or duplicate panel id");
      ids.add(name);
      if (panel.type === "breakdown" && panel.id !== table?.id)
        fail("only one paged table is supported");
      if (panel.type === "distribution") continue;
      if (new Set(panel.metrics).size !== panel.metrics.length)
        fail("duplicate metric in panel");
      for (const metric of panel.metrics) {
        if (!Object.hasOwn(metrics, metric) || metric === "constructor")
          fail(`unknown metric ${metric}`);
        if (
          panel.type !== "breakdown" &&
          !definition.read &&
          !metrics[metric].read
        )
          fail(`missing reader for ${metric}`);
        if (
          panel.type === "trend" &&
          (metrics[metric].scope === "now" ||
            metrics[metric].unit !== metrics[panel.metrics[0]].unit)
        )
          fail("trends need period metrics with matching units");
      }
    }
    if (new Set(overview).size !== overview.length)
      fail("duplicate overview metric");
    const cards =
      info.panels.find(panel => panel.type === "kpi")?.metrics ?? [];
    if (overview.some(metric => !cards.includes(metric)))
      fail("overview requires a KPI");
    return { definition, pluginId, info };
  });
};

const pluginContext = (
  { c, plan, sources, restricted, coverage, access }: AnalyticsReportContext,
  tableOnly: boolean,
): AnalyticsPluginContext => ({
  c,
  plan,
  sources,
  restricted,
  coverage,
  viewer: access.viewer,
  tableOnly,
});

const metricOf = (definition: AnalyticsReportDefinition, id: string) => {
  const { unit, polarity = "up" } = definition.metrics[id];
  return { id, unit, polarity };
};

const rankedTable = (
  context: AnalyticsReportContext,
  definition: AnalyticsReportDefinition,
  panel: Extract<AnalyticsPanelDefinition, { type: "breakdown" }>,
  rows: AnalyticsBreakdown["rows"] | undefined,
  page: number,
) => {
  if (!rows) throw new Error("Missing analytics table rows.");
  const { plan, sectionsPageSize: pageSize } = context;
  const sort = plan.sort ?? panel.metrics[0];
  const sorted = sortBreakdownRows(rows, sort, plan.order);
  const table = zodAnalyticsBreakdown.parse({
    id: panel.id,
    columns: panel.metrics.map(id => metricOf(definition, id)),
    sort,
    order: plan.order,
    page,
    pageSize,
    total: rows.length,
    rows: sorted.slice((page - 1) * pageSize, page * pageSize),
  });
  for (const row of table.rows) {
    if (row.href !== null && !/^\/(?![\\/])[^\p{Cc}\\]*$/u.test(row.href))
      throw new Error("Expected an internal analytics link.");
  }
  return table;
};

export const pluginBreakdown = async (
  context: AnalyticsReportContext,
  { definition, info }: RegisteredAnalyticsReport,
  page: number,
) => {
  const table = info.panels.find(panel => panel.type === "breakdown");
  if (!table) return null;
  const result = await definition.read?.(pluginContext(context, true));
  return rankedTable(context, definition, table, result?.rows, page);
};

export const buildPluginReport = async (
  context: AnalyticsReportContext,
  { definition, info }: RegisteredAnalyticsReport,
): Promise<AnalyticsReportBody> => {
  const ctx = pluginContext(context, false);
  const { plan } = ctx;
  const result = await definition.read?.(ctx);
  const values = new Map<string, RangeValue>();
  for (const panel of info.panels) {
    if (panel.type !== "kpi" && panel.type !== "trend") continue;
    for (const id of panel.metrics) {
      if (values.has(id)) continue;
      const read =
        result?.values?.[id] ?? (await definition.metrics[id].read?.(ctx));
      if (!read) throw new Error(`Missing analytics metric "${id}".`);
      values.set(id, read);
    }
  }
  const valueOf = (id: string) => {
    const read = values.get(id);
    if (!read) throw new Error(`Missing analytics metric "${id}".`);
    return read;
  };
  const body: AnalyticsReportBody = {
    kpis: [],
    charts: [],
    distributions: [],
    breakdowns: [],
    cohorts: null,
    collected: result?.collected ?? [],
    notices: result?.notices ?? [],
  };
  for (const panel of info.panels) {
    switch (panel.type) {
      case "kpi":
        for (const id of panel.metrics) {
          const kpi =
            definition.metrics[id].scope === "now"
              ? nowKpi(id, valueOf(id)(plan.range))
              : periodKpi(plan, id, valueOf(id));
          body.kpis.push(
            zodAnalyticsKpi.parse({ ...kpi, ...metricOf(definition, id) }),
          );
        }
        break;
      case "trend":
        body.charts.push(
          zodAnalyticsChart.parse(
            reportChart(
              plan,
              panel.id,
              panel.sampling ?? "sum",
              panel.metrics.map(id => ({
                ...bucketSeries(plan, id, valueOf(id)),
                ...metricOf(definition, id),
              })),
            ),
          ),
        );
        break;
      case "distribution": {
        const bins = result?.distributions?.[panel.id];
        if (!bins) throw new Error("Missing analytics distribution.");
        body.distributions.push(
          zodAnalyticsDistribution.parse({
            bins,
            id: panel.id,
            metric: panel.metric,
            scope: "period",
            total: bins.reduce((sum, bin) => sum + bin.count, 0),
          }),
        );
        break;
      }
      case "breakdown":
        body.breakdowns.push(
          rankedTable(context, definition, panel, result?.rows, 1),
        );
        break;
    }
  }
  return body;
};
