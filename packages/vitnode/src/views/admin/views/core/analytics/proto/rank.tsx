import { RankingIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

import type { LayoutProps } from "./report";

import { AnalyticsDelta } from "../delta";
import { useAnalyticsFormat, useAnalyticsText } from "../format";
import { useAnalyticsReport } from "../report-context";
import { Amount, Cohorts, MetricIcon, metricSeries, Panels } from "./report";

const useLeaders = (item: LayoutProps["active"]) => {
  const { distribution } = item;
  const { data, label, seriesLabel } = useAnalyticsReport();
  const t = useTranslations("admin.analytics");
  const format = useAnalyticsFormat();
  if (data.cohorts?.rows.some(row => row.size > 0))
    return {
      title: t("charts.cohorts"),
      unit: "count" as const,
      rows: data.cohorts.rows.map(row => ({
        name: format.cohort(row),
        value: row.size,
      })),
      description: t("cohorts.size"),
    };
  if (distribution)
    return {
      title: label(`charts.${distribution.id}`),
      unit: "count" as const,
      rows: distribution.bins.map(bin => ({
        name: label(`bins.${bin.id}`),
        value: bin.count,
      })),
      description:
        distribution.scope === "now"
          ? t("distribution.now", { cutoff: format.instant(data.cutoff) })
          : label(`units.${distribution.id}`),
    };
  const trend = metricSeries(item);
  if (!trend) return null;
  const { chart, series, stacked, points } = trend;
  return {
    title: stacked ? label(`charts.${chart.id}`) : seriesLabel(series),
    unit: series.unit,
    description: t(`table.${data.filters.grain}`),
    rows: chart.buckets.flatMap((bucket, index) => {
      const value = points[index];
      if (value === null || value === undefined) return [];
      return [
        {
          name:
            format.cohort(bucket) +
            (bucket.partial ? " " + t("chart.partial") : ""),
          value,
        },
      ];
    }),
  };
};

const Leaders = ({ active, animate, replay }: LayoutProps) => {
  const leaders = useLeaders(active);
  const { label, data } = useAnalyticsReport();
  const text = useAnalyticsText();
  const format = useAnalyticsFormat();
  const { kpi } = active;
  const top =
    leaders?.rows.toSorted((a, b) => b.value - a.value).slice(0, 5) ?? [];
  const highest = top[0]?.value ?? 0;
  return (
    <Card variant="secondary">
      <CardHeader>
        <CardTitle className="flex items-center gap-2" render={<h2 />}>
          <RankingIcon weight="duotone" aria-hidden className="size-5" />
          {highest > 0 && leaders ? leaders.title : label(`metrics.${kpi.id}`)}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div
          key={kpi.id}
          className={cn(
            "flex flex-col gap-3",
            (animate || replay) && "report-reveal",
          )}
        >
          {leaders && highest > 0 ? (
            <>
              <p className="text-muted-foreground text-sm">
                {leaders.description}
              </p>
              <ol className="flex flex-col gap-3">
                {top.map(({ name, value }, index) => (
                  <li
                    className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1 tabular-nums"
                    key={name}
                    style={{ animationDelay: `${index * 18}ms` }}
                  >
                    <span className="text-muted-foreground text-xs">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <span>{name}</span>
                    <strong className="font-medium">
                      {format.value(leaders.unit, value)}
                    </strong>
                    <span
                      aria-hidden
                      className="bg-muted col-span-2 col-start-2 h-1.5 overflow-hidden rounded-full"
                    >
                      <span
                        className="bg-chart-1 block h-full origin-left rounded-full rtl:origin-right"
                        style={{ transform: `scaleX(${value / highest})` }}
                      />
                    </span>
                  </li>
                ))}
              </ol>
              {data.cohorts ? (
                <p className="text-muted-foreground border-t pt-3 leading-relaxed">
                  {label(`definitions.${kpi.id}`)}
                </p>
              ) : null}
            </>
          ) : (
            <>
              <p className="text-2xl font-semibold">
                <Amount kpi={kpi} />
              </p>
              <p className="text-muted-foreground leading-relaxed">
                {kpi.current.value === null
                  ? text.reason(kpi.current.reason)
                  : label(`definitions.${kpi.id}`)}
              </p>
            </>
          )}
        </div>
      </CardContent>
    </Card>
  );
};

export const Rank = (props: LayoutProps) => {
  const { active, items, choose } = props;
  const { data, label } = useAnalyticsReport();
  const t = useTranslations("admin.analytics");
  const compare = !!data.previousRange;
  const grid = compare
    ? "@xl/matrix:grid-cols-[minmax(0,1.5fr)_1fr_1fr_1.2fr]"
    : "@xl/matrix:grid-cols-[2fr_1fr]";
  const overview = data.report === "overview";
  return (
    <>
      <div className="grid grid-cols-1 items-start gap-4 @5xl/report:grid-cols-[minmax(0,2fr)_minmax(17rem,1fr)]">
        <Card className="@container/matrix">
          <div
            className={cn(
              "text-muted-foreground grid grid-cols-2 items-center gap-2 px-4 py-3 text-xs font-medium",
              !compare && "@max-xl/matrix:hidden",
              grid,
            )}
          >
            <span className="@max-xl/matrix:hidden">{t("help.metrics")}</span>
            <span>{t("chart.this_period")}</span>
            {compare ? (
              <>
                <span>{t("table.previous")}</span>
                <span className="@max-xl/matrix:hidden">
                  {t("table.change")}
                </span>
              </>
            ) : null}
          </div>
          <CardContent
            className="divide-y p-0"
            role="group"
            aria-label={t("help.metrics")}
          >
            {items.map(({ kpi }) => (
              <button
                type="button"
                aria-pressed={active.kpi === kpi}
                key={kpi.id}
                onClick={event => choose(kpi.id, event)}
                className={cn(
                  "hover:bg-accent hover:text-accent-foreground aria-pressed:bg-primary/10 aria-pressed:text-foreground ease-fluid focus-visible:outline-ring grid min-h-16 w-full grid-cols-2 items-center gap-2 px-4 py-3 text-start tabular-nums transition-colors duration-150 first:rounded-t-lg last:rounded-b-lg focus-visible:outline-2 motion-reduce:transition-none",
                  grid,
                )}
              >
                <span className="flex items-center gap-2 font-medium @max-xl/matrix:col-span-full">
                  <MetricIcon id={kpi.id} />
                  {label(`metrics.${kpi.id}`)}
                </span>
                <span className="flex flex-col items-start gap-1 font-semibold">
                  <span className="sr-only">{t("chart.this_period")}</span>
                  <Amount kpi={kpi} />
                </span>
                {compare ? (
                  <>
                    <span className="text-muted-foreground flex flex-col items-start gap-1">
                      <span className="sr-only">{t("table.previous")}</span>
                      <Amount kpi={kpi} previous />
                    </span>
                    <span className="empty:hidden @max-xl/matrix:col-span-full">
                      <AnalyticsDelta
                        {...kpi}
                        polarity={
                          kpi.id === "dau_mau" ? "neutral" : kpi.polarity
                        }
                      />
                    </span>
                  </>
                ) : null}
              </button>
            ))}
          </CardContent>
        </Card>
        <Leaders {...props} />
      </div>
      <Cohorts {...props} />
      <Panels
        charts={overview ? (active.chart ? [active.chart] : []) : data.charts}
        distributions={data.distributions}
      />
    </>
  );
};
