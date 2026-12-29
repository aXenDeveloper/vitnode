import type { AnalyticsCapabilities } from "@vitnode/api/lib/analytics/contract";

import { ArrowClockwiseIcon } from "@phosphor-icons/react/ssr";
import {
  keepPreviousData,
  useQuery,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { cn } from "cn";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PageTitle } from "@/components/ui/page-title";
import { isAdminRequestError } from "@/views/admin/admin-request";
import {
  analyticsCapabilitiesQueryOptions,
  analyticsReportQueryOptions,
} from "@/views/admin/views/core/analytics/analytics-query";
import { AnalyticsExportMenu } from "@/views/admin/views/core/analytics/export-menu";
import { useAnalyticsFormat } from "@/views/admin/views/core/analytics/format";
import { AnalyticsHelpButton } from "@/views/admin/views/core/analytics/help-button";
import { AnalyticsNotices } from "@/views/admin/views/core/analytics/notices";
import { AnalyticsReportProvider } from "@/views/admin/views/core/analytics/report-context";
import {
  AnalyticsReportError,
  AnalyticsReportRestricted,
  AnalyticsReportSkeleton,
  AnalyticsReportUnavailable,
} from "@/views/admin/views/core/analytics/report-states";
import {
  ANALYTICS_REPORT_VIEWS,
  PluginReport,
} from "@/views/admin/views/core/analytics/reports";
import {
  AnalyticsFilters,
  AnalyticsFiltersDrawer,
  AnalyticsRangePicker,
} from "@/views/admin/views/core/analytics/toolbar";

import type { AdminAnalyticsRouteData } from "./route";
import type { AnalyticsSearch } from "./route-search";

import { RouteMessages } from "../../i18n/route-messages";
import { analyticsNamespaces } from "./route";
import { normalizeAnalyticsSearch } from "./route-search";

export interface AdminAnalyticsRouteProps extends AdminAnalyticsRouteData {
  navigate: (options: {
    resetScroll: boolean;
    search: AnalyticsSearch;
  }) => Promise<void>;
}

const AnalyticsReportScreen = ({
  adminUserId,
  capabilities,
  description,
  navigate,
  report,
  search,
  title,
}: AdminAnalyticsRouteProps & { capabilities: AnalyticsCapabilities }) => {
  const t = useTranslations("admin.analytics");
  const tErrors = useTranslations("core.global.errors");
  const locale = useLocale();
  const format = useAnalyticsFormat();
  const isAvailable = capabilities.reports.includes(report);
  const query = useQuery({
    ...analyticsReportQueryOptions({ adminUserId, locale, report, search }),
    enabled: isAvailable,
    placeholderData: keepPreviousData,
  });
  const { data, error, isError, isFetching, isPlaceholderData, refetch } =
    query;
  // Moderation is the one report no plugin adds, so only the role can hide it.
  const isRestricted =
    (!isAvailable && report === "moderation") ||
    (isAdminRequestError(error) && error.status === 403);
  const hasToolbar = isAvailable && !isRestricted;
  const plugin = capabilities.pluginReports.find(info => info.id === report);
  const View = plugin ? PluginReport : ANALYTICS_REPORT_VIEWS[report];

  const change = React.useCallback(
    (next: AnalyticsSearch) => {
      void navigate({
        resetScroll: false,
        search: normalizeAnalyticsSearch(report, plugin)(next),
      });
    },
    [navigate, report, plugin],
  );
  const refresh = React.useCallback(async () => {
    const result = await refetch();

    return !result.isError;
  }, [refetch]);
  const refreshTable = React.useCallback(() => {
    void refresh();
  }, [refresh]);
  const toolbar = { capabilities, onChange: change, report, search };
  const refreshedAt = (data?.status ?? capabilities.status).refreshedAt;

  return (
    <div className="@container/report flex flex-col gap-6 p-4 sm:p-6">
      <div className="flex flex-col gap-4">
        <PageTitle
          className="mb-0"
          desc={
            <>
              {description}
              {hasToolbar ? (
                // Under the title, so filters that wrap never move it.
                <span className="flex flex-wrap items-center gap-x-3 text-xs">
                  {refreshedAt ? (
                    <span>
                      {t("toolbar.refreshed", {
                        date: format.instant(refreshedAt),
                      })}
                    </span>
                  ) : null}
                  <AnalyticsHelpButton
                    plugin={plugin}
                    report={report}
                    sources={capabilities.sources}
                  />
                </span>
              ) : null}
            </>
          }
          h1={title}
        >
          {hasToolbar ? (
            <>
              <AnalyticsRangePicker {...toolbar} />
              <div className="flex gap-2 *:flex-1 @2xl/report:contents">
                <AnalyticsFiltersDrawer {...toolbar} />
                {capabilities.canExport && data && !isPlaceholderData ? (
                  <AnalyticsExportMenu
                    data={data}
                    onRefresh={refresh}
                    search={search}
                  />
                ) : null}
              </div>
            </>
          ) : null}
        </PageTitle>
        {hasToolbar ? (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            {data ? (
              <p className="text-sm font-medium">
                {format.range(data.range)}
                {data.previousRange ? (
                  <span className="text-muted-foreground block font-normal @2xl/report:hidden">
                    {t("toolbar.compared_with", {
                      range: format.range(data.previousRange),
                    })}
                  </span>
                ) : null}
              </p>
            ) : null}
            <AnalyticsFilters
              {...toolbar}
              compareLabel={
                data?.previousRange
                  ? t("toolbar.compare_with", {
                      range: format.range(data.previousRange),
                    })
                  : t("toolbar.compare_long")
              }
            />
          </div>
        ) : null}
      </div>

      {isRestricted ? (
        <AnalyticsReportRestricted />
      ) : !isAvailable ? (
        <AnalyticsReportUnavailable />
      ) : !data ? (
        isError ? (
          <AnalyticsReportError
            error={error}
            isRetrying={isFetching}
            onReset={() => {
              change({
                ...search,
                from: undefined,
                range: undefined,
                section: undefined,
                to: undefined,
                type: undefined,
              });
            }}
            onRetry={refreshTable}
          />
        ) : (
          <AnalyticsReportSkeleton
            report={report}
            count={
              plugin?.panels.find(panel => panel.type === "kpi")?.metrics.length
            }
          />
        )
      ) : (
        <AnalyticsReportProvider capabilities={capabilities} data={data}>
          <div
            aria-busy={isFetching}
            className={cn(
              "flex flex-col gap-6 transition-opacity duration-150 ease-out motion-reduce:transition-none",
              isPlaceholderData && "opacity-60",
            )}
          >
            {isError ? (
              <Alert variant="warning">
                <AlertTitle>{t("states.refetch.title")}</AlertTitle>
                <AlertDescription>{t("states.refetch.desc")}</AlertDescription>
                <AlertAction>
                  <Button
                    isLoading={isFetching}
                    onClick={refreshTable}
                    size="sm"
                    variant="outline"
                  >
                    <ArrowClockwiseIcon aria-hidden />
                    {tErrors("try_again")}
                  </Button>
                </AlertAction>
              </Alert>
            ) : null}
            <AnalyticsNotices data={data} />
            <View
              adminUserId={adminUserId}
              onChange={change}
              onRefresh={refreshTable}
              search={search}
            />
          </div>
        </AnalyticsReportProvider>
      )}
    </div>
  );
};

/** One report, with the names its plugins give their content. */
export const AdminAnalyticsRouteContent = (props: AdminAnalyticsRouteProps) => {
  const locale = useLocale();
  const { data: capabilities } = useSuspenseQuery(
    analyticsCapabilitiesQueryOptions({
      adminUserId: props.adminUserId,
      locale,
    }),
  );
  const namespaces = React.useMemo(
    () => analyticsNamespaces(capabilities, props.report, props.search.summary),
    [capabilities, props.report, props.search.summary],
  );

  return (
    <RouteMessages namespaces={namespaces}>
      <AnalyticsReportScreen
        key={props.report}
        {...props}
        capabilities={capabilities}
      />
    </RouteMessages>
  );
};
