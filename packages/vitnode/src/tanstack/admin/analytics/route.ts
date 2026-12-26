import type {
  AnalyticsCapabilities,
  AnalyticsReportId,
} from "@vitnode/api/lib/analytics/contract";

import { redirect, notFound } from "@tanstack/react-router";
import { contentI18nKeys } from "@vitnode/api/content/admin/labels";
import { createTranslator } from "use-intl";

import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import {
  fitNamespaceList,
  MAX_NAMESPACES,
  type PluginRouteTranslator,
} from "@/routing";
import { ADMIN_ANALYTICS_PERMISSIONS } from "@/views/admin/views/core/analytics/analytics-permissions";
import {
  analyticsCapabilitiesQueryOptions,
  analyticsReportQueryKey,
  analyticsReportQueryOptions,
} from "@/views/admin/views/core/analytics/analytics-query";

import type { AdminScreenContext } from "../screen";
import type { AnalyticsSearch } from "./route-search";

import { intlQueryOptions } from "../../i18n/query";
import { adminIdentityOf } from "../identity";
import { ADMIN_ANALYTICS_NAMESPACES } from "../namespaces";
import { requireAdminPermission } from "../screen";
import {
  ANALYTICS_PATH,
  ANALYTICS_ROUTE_PARAMS,
  dropStaleAnalyticsFilters,
  isSameAnalyticsSearch,
  normalizeAnalyticsSearch,
} from "./route-search";

const STATIC = { staleTime: "static" } as const;

export interface AdminAnalyticsRouteData {
  adminUserId: AdminIdentity;
  description: string;
  report: AnalyticsReportId;
  search: AnalyticsSearch;
  title: string;
}

type AnalyticsLoaderContext = AdminScreenContext & {
  t: PluginRouteTranslator;
};

/**
 * The messages that name every content source: its plugin and its content
 * type. Known only once the API says which sources there are.
 */
export const analyticsSourceNamespaces = (
  sources: AnalyticsCapabilities["sources"],
): string[] => [
  ...new Set(
    sources.flatMap(({ contentTypeId, pluginId }) => [
      `${pluginId}.title`,
      contentI18nKeys({ id: contentTypeId }, pluginId).title.replace(
        /\.title$/,
        "",
      ),
    ]),
  ),
];

/** Load only the chosen plugin's report labels along with the source names. */
export const analyticsNamespaces = (
  capabilities: AnalyticsCapabilities,
  report: string,
  summary?: string,
) =>
  fitNamespaceList(
    [
      ...ADMIN_ANALYTICS_NAMESPACES,
      ...analyticsSourceNamespaces(capabilities.sources),
      ...capabilities.pluginReports
        .filter(info => info.id === report || info.id === summary)
        .map(info => info.namespace),
    ],
    MAX_NAMESPACES,
  );

const loadCapabilities = async ({
  adminAccess,
  locale,
  queryClient,
}: AnalyticsLoaderContext) => {
  requireAdminPermission(adminAccess, ADMIN_ANALYTICS_PERMISSIONS.view);
  const adminUserId = adminIdentityOf(adminAccess);

  return {
    adminUserId,
    capabilities: await queryClient.query({
      ...analyticsCapabilitiesQueryOptions({ adminUserId, locale }),
      ...STATIC,
    }),
  };
};

/** `/admin/core/analytics` opens the first report this admin may read. */
export const loadAnalyticsLanding = async (
  context: AnalyticsLoaderContext & { search: AnalyticsSearch },
): Promise<never> => {
  const { capabilities } = await loadCapabilities(context);
  const report = capabilities.reports[0] ?? "overview";

  // oxlint-disable-next-line typescript/only-throw-error -- the router's own control-flow signal
  throw redirect({
    replace: true,
    search: normalizeAnalyticsSearch(report)(context.search),
    to: `${ANALYTICS_PATH}/${report}`,
  });
};

/**
 * Warms one report. Moving between dates keeps the numbers on screen while the
 * next ones load, and a failure is the screen's to explain.
 */
export const loadAnalyticsReport = async (
  context: AnalyticsLoaderContext & {
    report: AnalyticsReportId;
    search: AnalyticsSearch;
  },
): Promise<AdminAnalyticsRouteData> => {
  const { locale, queryClient, report, t } = context;
  const { adminUserId, capabilities } = await loadCapabilities(context);
  const plugin = capabilities.pluginReports.find(info => info.id === report);
  const known = Object.hasOwn(ANALYTICS_ROUTE_PARAMS, report);
  if (!known && !plugin) {
    // oxlint-disable-next-line typescript/only-throw-error -- TanStack Router control flow
    throw notFound();
  }
  // The router lays the validated params over the raw ones, so a param that
  // was dropped as invalid is still here. The URL is put right instead.
  const search = dropStaleAnalyticsFilters(
    normalizeAnalyticsSearch(report, plugin)(context.search),
    plugin
      ? {
          sources: capabilities.sources.filter(source =>
            plugin.sourceKeys.includes(source.key),
          ),
        }
      : capabilities,
  );
  if (
    search.summary &&
    !capabilities.pluginReports.some(
      info => info.id === search.summary && info.overview.length,
    )
  )
    delete search.summary;
  if (!isSameAnalyticsSearch(search, context.search)) {
    // oxlint-disable-next-line typescript/only-throw-error -- the router's own control-flow signal
    throw redirect({
      replace: true,
      search,
      to: `${ANALYTICS_PATH}/${report}`,
    });
  }

  const labels = queryClient.query({
    ...intlQueryOptions({
      locale,
      namespaces: analyticsNamespaces(capabilities, report, search.summary),
    }),
    ...STATIC,
  });
  const isShowing = queryClient
    .getQueriesData({ queryKey: analyticsReportQueryKey(adminUserId, report) })
    .some(([, data]) => data !== undefined);
  const numbers = capabilities.reports.includes(report)
    ? queryClient
        .query({
          ...analyticsReportQueryOptions({
            adminUserId,
            locale,
            report,
            search,
          }),
          ...STATIC,
        })
        .catch(() => undefined)
    : undefined;

  const [messages] = await Promise.all([
    labels,
    isShowing ? undefined : numbers,
  ]);
  const translate = plugin
    ? (createTranslator({ locale, messages: messages.messages }) as unknown as (
        key: string,
      ) => string)
    : t;
  const prefix = plugin?.namespace ?? `admin.analytics.reports.${report}`;

  return {
    adminUserId,
    description: translate(`${prefix}.desc`),
    report,
    search,
    title: translate(`${prefix}.title`),
  };
};
