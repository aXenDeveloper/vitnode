import type {
  AnalyticsBreakdownId,
  AnalyticsChartId,
  AnalyticsMetricId,
  AnalyticsReport,
  AnalyticsReportId,
} from "@vitnode/api/lib/analytics/contract";

import { ArrowRightIcon, WarningIcon } from "@phosphor-icons/react/ssr";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import type {
  AnalyticsOverviewChart,
  AnalyticsSearch,
} from "@/tanstack/admin/analytics/route-search";
import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  ANALYTICS_OVERVIEW_CHARTS,
  ANALYTICS_PATH,
  ANALYTICS_ROUTE_PARAMS,
  sharedAnalyticsSearch,
} from "@/tanstack/admin/analytics/route-search";
import { isAdminRequestError } from "@/views/admin/admin-request";

import { analyticsBreakdownQueryOptions } from "./analytics-query";
import { AnalyticsBreakdownTable } from "./breakdown-table";
import { AnalyticsCohortPanel } from "./cohort-panel";
import { AnalyticsDistributionPanel } from "./distribution-panel";
import { useAnalyticsFormat } from "./format";
import { AnalyticsKpiCards } from "./kpi-cards";
import { AnalyticsMetricSwitch } from "./metric-switch";
import { useAnalyticsReport } from "./report-context";
import { AnalyticsTrendPanel } from "./trend-panel";

export interface AnalyticsReportViewProps {
  adminUserId: AdminIdentity;
  onChange: (search: AnalyticsSearch) => void;
  /** Loads the whole report again, when a table outlived its cutoff. */
  onRefresh: () => void;
  search: AnalyticsSearch;
}

const chartOf = (data: AnalyticsReport, id: AnalyticsChartId) =>
  data.charts.find(chart => chart.id === id);

const breakdownOf = (data: AnalyticsReport, id: AnalyticsBreakdownId) =>
  data.breakdowns.find(breakdown => breakdown.id === id);

const TWO_COLUMNS = "grid grid-cols-1 gap-6 @4xl/report:grid-cols-2";

/** Views were not collected for the whole period, so the order is a partial one. */
const useViewsNote = (): null | string => {
  const t = useTranslations("admin.analytics.notes");
  const format = useAnalyticsFormat();
  const { data } = useAnalyticsReport();
  const views = data.coverage.find(({ id }) => id === "content_views");
  if (!views || views.current === "full") return null;

  return views.since !== null && views.since > data.range.start
    ? t("views_partial", { date: format.day(views.since) })
    : t("views_incomplete");
};

/** The report's ranked table: its first page came with the report, others load. */
const PagedBreakdown = ({
  adminUserId,
  description,
  id,
  marksWorse,
  notes,
  onChange,
  onRefresh,
  report,
  search,
}: AnalyticsReportViewProps & {
  description: string;
  id: AnalyticsBreakdownId;
  marksWorse?: boolean;
  notes?: (null | string)[];
  report: AnalyticsReportId;
}) => {
  const t = useTranslations("admin.analytics.breakdowns.error");
  const tErrors = useTranslations("core.global.errors");
  const locale = useLocale();
  const { data } = useAnalyticsReport();
  const first = breakdownOf(data, id);
  const [defaultSort] = ANALYTICS_ROUTE_PARAMS[report].sorts;
  const isFirst = !search.page && !search.sort && !search.order;
  const page = useQuery({
    ...analyticsBreakdownQueryOptions({
      adminUserId,
      cutoff: data.cutoff,
      locale,
      report,
      search,
    }),
    enabled: !isFirst,
    placeholderData: keepPreviousData,
  });
  const isExpired =
    !isFirst && isAdminRequestError(page.error) && page.error.status === 409;

  React.useEffect(() => {
    if (isExpired) onRefresh();
  }, [isExpired, onRefresh]);

  const breakdown = isFirst ? first : (page.data ?? first);
  if (!breakdown) return null;

  return (
    <div className="flex flex-col gap-3">
      {!isFirst && page.isError && !isExpired ? (
        <Alert variant="warning">
          <AlertTitle>{t("title")}</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center gap-3">
            {t("desc")}
            <Button
              isLoading={page.isFetching}
              onClick={() => void page.refetch()}
              size="sm"
              variant="outline"
            >
              <WarningIcon aria-hidden weight="duotone" />
              {tErrors("try_again")}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}
      <AnalyticsBreakdownTable
        breakdown={breakdown}
        description={description}
        isFetching={!isFirst && page.isFetching}
        marksWorse={marksWorse}
        notes={notes}
        onPageChange={next => {
          onChange({ ...search, page: next > 1 ? next : undefined });
        }}
        onSort={(sort, order) => {
          onChange({
            ...search,
            order: order === "asc" ? "asc" : undefined,
            page: undefined,
            sort: sort === defaultSort ? undefined : sort,
          });
        }}
      />
    </div>
  );
};

/** What the Overview's headline numbers draw, and where each is told in full. */
const OVERVIEW_METRICS: Record<
  AnalyticsOverviewChart,
  { kpi: AnalyticsMetricId; report: "content" | "members" }
> = {
  active: { kpi: "active_members", report: "members" },
  publications: { kpi: "publications", report: "content" },
  registrations: { kpi: "registrations", report: "members" },
  views: { kpi: "views", report: "content" },
};

/** Enough to see what works; the Content report ranks the rest. */
const OVERVIEW_ITEMS = 5;

const ReportLink = ({
  children,
  report,
  search,
}: {
  children: React.ReactNode;
  report: AnalyticsReportId;
  search: AnalyticsSearch;
}) => (
  <Button
    nativeButton={false}
    render={
      <Link
        search={sharedAnalyticsSearch(search)}
        to={`${ANALYTICS_PATH}/${report}`}
      />
    }
    className="@max-2xl/report:h-11"
    size="sm"
    variant="outline"
  >
    {children}
    <ArrowRightIcon aria-hidden className="rtl:rotate-180" />
  </Button>
);

const OverviewReport = ({ onChange, search }: AnalyticsReportViewProps) => {
  const t = useTranslations("admin.analytics");
  const { data } = useAnalyticsReport();
  const viewsNote = useViewsNote();
  const metrics = ANALYTICS_OVERVIEW_CHARTS.flatMap(id => {
    const { kpi: kpiId, report } = OVERVIEW_METRICS[id];
    const chart = chartOf(data, id);
    const kpi = data.kpis.find(item => item.id === kpiId);

    return chart && kpi ? [{ chart, id, kpi, report }] : [];
  });
  const active = metrics.find(({ id }) => id === search.metric) ?? metrics[0];
  const types = breakdownOf(data, "types");
  const items = breakdownOf(data, "items");

  return (
    <>
      {active ? (
        <AnalyticsTrendPanel
          chart={active.chart}
          height={230}
          lead={
            <AnalyticsMetricSwitch
              items={metrics}
              label={t("chart.metric")}
              onSelect={id => {
                onChange({
                  ...search,
                  metric: id === ANALYTICS_OVERVIEW_CHARTS[0] ? undefined : id,
                });
              }}
              search={search}
              selected={active.id}
            />
          }
          link={
            // More active members doesn't say whether the same ones return.
            active.id === "active" ? (
              <ReportLink report="retention" search={search}>
                {t("chart.see_retention")}
              </ReportLink>
            ) : null
          }
        />
      ) : null}
      {types || items ? (
        <div className="grid grid-cols-1 gap-6 @4xl/report:grid-cols-[2fr_3fr]">
          {types ? (
            <AnalyticsBreakdownTable
              breakdown={types}
              // Its rows share the height of the taller ranking beside it.
              className="[&_[data-slot=table-container]]:h-full [&_table]:h-full"
              description={t("breakdowns.types.desc.overview")}
              notes={[t("notes.share_of_published")]}
              shareOf="publications"
            />
          ) : null}
          {items ? (
            <AnalyticsBreakdownTable
              action={
                <ReportLink report="content" search={search}>
                  {t("breakdowns.see_all")}
                </ReportLink>
              }
              breakdown={items}
              description={t("breakdowns.items.desc.overview")}
              limit={OVERVIEW_ITEMS}
              notes={[viewsNote]}
            />
          ) : null}
        </div>
      ) : null}
    </>
  );
};

const Charts = ({
  className,
  ids,
}: {
  className?: string;
  ids: AnalyticsChartId[];
}) => {
  const { data } = useAnalyticsReport();
  const charts = ids.flatMap(id => chartOf(data, id) ?? []);
  if (charts.length === 0) return null;

  return (
    <div className={className}>
      {charts.map(chart => (
        <AnalyticsTrendPanel chart={chart} key={chart.id} />
      ))}
    </div>
  );
};

const MembersReport = () => (
  <>
    <AnalyticsKpiCards />
    <Charts ids={["active"]} />
    <Charts className={TWO_COLUMNS} ids={["registrations", "contributors"]} />
    <Charts ids={["stickiness"]} />
  </>
);

/** Twelve weeks: enough for the first cohorts to fill every column. */
const COHORT_DAYS = 90;

const RetentionReport = ({ onChange, search }: AnalyticsReportViewProps) => {
  const { data } = useAnalyticsReport();

  return (
    <>
      <AnalyticsKpiCards />
      {data.cohorts ? (
        <AnalyticsCohortPanel
          cohorts={data.cohorts}
          onExtend={
            data.range.days < COHORT_DAYS
              ? () => {
                  onChange({
                    ...search,
                    from: undefined,
                    range: "90d",
                    to: undefined,
                  });
                }
              : undefined
          }
        />
      ) : null}
    </>
  );
};

const ContentReport = (props: AnalyticsReportViewProps) => {
  const t = useTranslations("admin.analytics");
  const { data } = useAnalyticsReport();
  const viewsNote = useViewsNote();
  const types = breakdownOf(data, "types");
  const sections = breakdownOf(data, "sections");

  return (
    <>
      <AnalyticsKpiCards />
      <Charts ids={["publications"]} />
      <PagedBreakdown
        {...props}
        description={t("breakdowns.items.desc.content")}
        id="items"
        notes={[viewsNote]}
        report="content"
      />
      <Charts className={TWO_COLUMNS} ids={["views", "reactions"]} />
      {types ? (
        <AnalyticsBreakdownTable
          breakdown={types}
          description={t("breakdowns.types.desc.content")}
        />
      ) : null}
      {sections ? (
        <AnalyticsBreakdownTable
          breakdown={sections}
          description={t("breakdowns.sections.desc.content")}
          notes={[
            data.notices.includes("multiple_sections")
              ? t("notes.multiple_sections")
              : null,
          ]}
        />
      ) : null}
    </>
  );
};

const ForumReport = (props: AnalyticsReportViewProps) => {
  const t = useTranslations("admin.analytics");
  const { data } = useAnalyticsReport();
  const topics = chartOf(data, "topics");
  const [replies] = data.distributions;

  return (
    <>
      <AnalyticsKpiCards />
      <div className={TWO_COLUMNS}>
        {topics ? <AnalyticsTrendPanel chart={topics} /> : null}
        {replies ? <AnalyticsDistributionPanel distribution={replies} /> : null}
      </div>
      <PagedBreakdown
        {...props}
        description={t("breakdowns.sections.desc.forum")}
        id="sections"
        marksWorse
        report="forum"
      />
    </>
  );
};

const ModerationReport = () => {
  const { data } = useAnalyticsReport();
  const flow = chartOf(data, "flow");
  const [ages] = data.distributions;

  return (
    <>
      <AnalyticsKpiCards />
      <div className="grid grid-cols-1 gap-6 @4xl/report:grid-cols-[3fr_2fr]">
        {flow ? <AnalyticsTrendPanel chart={flow} /> : null}
        {ages ? <AnalyticsDistributionPanel distribution={ages} /> : null}
      </div>
    </>
  );
};

export const ANALYTICS_REPORT_VIEWS: Record<
  AnalyticsReportId,
  React.ComponentType<AnalyticsReportViewProps>
> = {
  content: ContentReport,
  forum: ForumReport,
  members: MembersReport,
  moderation: ModerationReport,
  overview: OverviewReport,
  retention: RetentionReport,
};
