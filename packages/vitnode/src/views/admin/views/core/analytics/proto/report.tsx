import type {
  AnalyticsKpi,
  AnalyticsChart,
  AnalyticsDistribution,
} from "@vitnode/api/lib/analytics/contract";

import {
  ChartLineIcon,
  ChatCircleIcon,
  ClockIcon,
  EyeIcon,
  FlagIcon,
  HeartIcon,
  NewspaperIcon,
  UsersIcon,
  UserPlusIcon,
  CheckCircleIcon,
  CalendarIcon,
  PencilSimpleIcon,
} from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import { SlidingNumber } from "@/components/ui/sliding-number";
import { ANALYTICS_OVERVIEW_CHARTS } from "@/tanstack/admin/analytics/route-search";

import type { AnalyticsReportViewProps, PrototypeSlots } from "../reports";

import { AnalyticsBreakdownTable } from "../breakdown-table";
import { AnalyticsCohortPanel } from "../cohort-panel";
import { AnalyticsDistributionPanel } from "../distribution-panel";
import { useAnalyticsFormat, useAnalyticsText } from "../format";
import { useAnalyticsReport } from "../report-context";
import { AnalyticsTrendPanel } from "../trend-panel";

const icons: Record<string, typeof ChartLineIcon> = {
  registrations: UserPlusIcon,
  active_members: UsersIcon,
  contributors: PencilSimpleIcon,
  publications: NewspaperIcon,
  views: EyeIcon,
  reactions: HeartIcon,
  reports_opened: FlagIcon,
  reports_resolved: CheckCircleIcon,
  reports_backlog: FlagIcon,
  resolution_median: ClockIcon,
  topics: ChatCircleIcon,
  replies: ChatCircleIcon,
  roots: NewspaperIcon,
  discussed: ChatCircleIcon,
  first_reply_median: ClockIcon,
  unanswered_24h: ClockIcon,
  solved_rate: CheckCircleIcon,
  unanswered_now: ChatCircleIcon,
  retention_d1: CalendarIcon,
  retention_d7: CalendarIcon,
  retention_d30: CalendarIcon,
};
export const MetricIcon = ({ id }: { id: string }) => {
  const Icon = icons[id] ?? ChartLineIcon;
  return <Icon aria-hidden weight="duotone" className="size-4 shrink-0" />;
};

export const Amount = ({
  kpi,
  previous = false,
}: {
  kpi: AnalyticsKpi;
  previous?: boolean;
}) => {
  const format = useAnalyticsFormat();
  const text = useAnalyticsText();
  const entry = previous ? kpi.previous : kpi.current;
  if (!entry) return "—";
  if (entry.value === null)
    return (
      <span title={text.reason(entry.reason)}>
        —<span className="sr-only">{text.reason(entry.reason)}</span>
      </span>
    );
  return kpi.unit === "seconds" ? (
    text.value(kpi.unit, entry)
  ) : (
    <SlidingNumber
      formatter={format.numberFormat(kpi.unit, entry.value)}
      value={entry.value}
    />
  );
};

const chartIds: Record<string, string> = {
  active_members: "active",
  dau_mau: "stickiness",
  reports_opened: "flow",
  reports_resolved: "flow",
};
const distributionIds: Record<string, string> = {
  reports_backlog: "report_age",
  first_reply_median: "first_reply",
  unanswered_24h: "first_reply",
};

// Only independent source series can be added together. Rolling windows overlap.
export const metricSeries = ({ chart, kpi }: LayoutProps["active"]) => {
  const series = chart?.series.find(s => s.id === kpi.id) ?? chart?.series[0];
  if (!chart || !series) return null;
  const stacked = chart.series.every(s => s.source !== null);
  const points = chart.buckets.map((bucket, index) => {
    if (!stacked) return series.points[index]?.value ?? null;
    let total = 0;
    for (const source of chart.series) {
      const amount = source.points[index]?.value;
      if (amount === null || amount === undefined) return null;
      total += amount;
    }
    return total;
  });
  return { chart, series, stacked, points };
};

export const useMetrics = ({ onChange, search }: AnalyticsReportViewProps) => {
  const { data, plugin } = useAnalyticsReport();
  const [picked, setPicked] = React.useState<string>();
  const [animate, setAnimate] = React.useState(false);
  const items = data.kpis.map(kpi => {
    const chart =
      data.charts.find(c => c.id === (chartIds[kpi.id] ?? kpi.id)) ??
      data.charts.find(c => c.series.some(s => s.id === kpi.id));
    const distribution = data.distributions.find(
      d => d.metric === kpi.id || d.id === distributionIds[kpi.id],
    );
    return { kpi, chart, distribution };
  });
  const overview = !plugin && data.report === "overview";
  const preferred = overview
    ? "publications"
    : data.report === "blog"
      ? "replies"
      : undefined;
  const available = items.filter(item => item.kpi.current.value !== null);
  const active =
    (overview && search.metric
      ? items.find(item => item.chart?.id === search.metric)
      : undefined) ??
    items.find(item => item.kpi.id === picked) ??
    available.find(item => item.kpi.id === preferred) ??
    available.find(item => item.chart) ??
    available[0] ??
    items[0];
  const choose = (id: string, event: React.MouseEvent) => {
    setAnimate(event.detail > 0);
    setPicked(id);
    if (overview) {
      const metric = ANALYTICS_OVERVIEW_CHARTS.find(
        key => key === items.find(item => item.kpi.id === id)?.chart?.id,
      );
      if (metric) onChange({ ...search, metric });
    }
  };
  return { active, items, choose, animate };
};
export type LayoutProps = AnalyticsReportViewProps &
  ReturnType<typeof useMetrics> & {
    active: ReturnType<typeof useMetrics>["items"][number];
    replay: boolean;
  };

export const Cohorts = ({ onChange, search }: AnalyticsReportViewProps) => {
  const { data } = useAnalyticsReport();
  return data.cohorts ? (
    <AnalyticsCohortPanel
      cohorts={data.cohorts}
      onExtend={
        data.range.days < 90
          ? () =>
              onChange({
                ...search,
                from: undefined,
                to: undefined,
                range: "90d",
              })
          : undefined
      }
    />
  ) : null;
};

export const Panels = ({
  charts,
  distributions,
}: {
  charts: AnalyticsChart[];
  distributions: AnalyticsDistribution[];
}) => {
  const panels = [
    ...charts.map(chart => (
      <AnalyticsTrendPanel key={chart.id} chart={chart} height={215} />
    )),
    ...distributions.map(distribution => (
      <AnalyticsDistributionPanel
        key={distribution.id}
        distribution={distribution}
      />
    )),
  ];
  if (!panels.length) return null;
  return (
    <div className="grid min-w-0 grid-cols-1 gap-4 @4xl/report:grid-cols-2 @4xl/report:[&>:last-child:nth-child(odd)]:col-span-2">
      {panels}
    </div>
  );
};

export const Details = ({
  slots,
  ...props
}: AnalyticsReportViewProps & { slots: PrototypeSlots }) => {
  const { PagedBreakdown, OverviewSummary, ReportLink, useViewsNote } = slots;
  const { data, plugin, label } = useAnalyticsReport();
  const { search } = props;
  const t = useTranslations("admin.analytics");
  const viewsNote = useViewsNote();
  if (plugin)
    return plugin.panels.map(panel =>
      panel.type === "breakdown" ? (
        <PagedBreakdown
          {...props}
          key={panel.id}
          id={panel.id}
          report={data.report}
          marksWorse={panel.marksWorse}
          description={label(`breakdowns.${panel.id}.desc`)}
        />
      ) : null,
    );
  const overview = data.report === "overview";
  if (!overview && data.report !== "content") return null;
  const types = data.breakdowns.find(b => b.id === "types");
  const items = data.breakdowns.find(b => b.id === "items");
  const sections = data.breakdowns.find(b => b.id === "sections");
  return (
    <>
      {overview && search.summary ? (
        <OverviewSummary
          {...props}
          key={search.summary}
          report={search.summary}
        />
      ) : null}
      {overview ? (
        <div className="flex flex-wrap gap-2">
          <ReportLink search={search} report="members">
            {t("reports.members.title")}
          </ReportLink>
          <ReportLink search={search} report="retention">
            {t("chart.see_retention")}
          </ReportLink>
          {items || types ? (
            <ReportLink search={search} report="content">
              {t("reports.content.title")}
            </ReportLink>
          ) : null}
        </div>
      ) : (
        <PagedBreakdown
          {...props}
          id="items"
          report="content"
          description={t("breakdowns.items.desc.content")}
          notes={[viewsNote]}
        />
      )}
      {types || sections || (overview && items) ? (
        <div className="grid min-w-0 grid-cols-1 gap-4 @5xl/report:grid-cols-[2fr_3fr] [&>:only-child]:col-span-full">
          {types ? (
            <AnalyticsBreakdownTable
              breakdown={types}
              description={t(
                overview
                  ? "breakdowns.types.desc.overview"
                  : "breakdowns.types.desc.content",
              )}
              notes={[t("notes.share_of_published")]}
              shareOf="publications"
            />
          ) : null}
          {overview && items ? (
            <AnalyticsBreakdownTable
              breakdown={items}
              description={t("breakdowns.items.desc.overview")}
              limit={5}
              notes={[viewsNote]}
              action={
                <ReportLink report="content" search={search}>
                  {t("breakdowns.see_all")}
                </ReportLink>
              }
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
        </div>
      ) : null}
    </>
  );
};
