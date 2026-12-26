import { CaretRightIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import { Card, CardContent } from "@/components/ui/card";

import type { LayoutProps } from "./report";

import { AnalyticsDelta } from "../delta";
import { AnalyticsDistributionPanel } from "../distribution-panel";
import { AnalyticsKpiBody } from "../kpi-cards";
import { useAnalyticsReport } from "../report-context";
import { AnalyticsTrendPanel } from "../trend-panel";
import { Amount, Cohorts, MetricIcon, metricSeries, Panels } from "./report";

const Trace = ({ item }: { item: LayoutProps["active"] }) => {
  const trend = metricSeries(item);
  if (!trend || trend.points.length < 2) return null;
  const { points } = trend;
  const peak = Math.max(0, ...points.map(value => value ?? 0));
  if (!peak) return null;
  const path = points
    .map((value, i) => {
      if (value === null) return "";
      const x = (i / (points.length - 1)) * 62 + 1;
      const y = 22 - (value / peak) * 20;
      return `${i === 0 || points[i - 1] === null ? "M" : "L"}${x},${y}`;
    })
    .join(" ");
  return (
    <svg
      aria-hidden
      className="text-chart-1 ms-auto hidden h-6 w-16 self-center @4xl/report:block"
      viewBox="0 0 64 24"
    >
      <path
        d={path}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
};

export const Pulse = (props: LayoutProps) => {
  const { active, animate, choose, items, replay } = props;
  const { data, label } = useAnalyticsReport();
  const t = useTranslations("admin.analytics");
  const { chart, distribution, kpi } = active;
  const cohorts = !!data.cohorts;
  return (
    <>
      <div
        className={cn(
          "grid min-w-0 grid-cols-1 items-start gap-4",
          cohorts
            ? "@5xl/report:grid-cols-[17rem_minmax(0,1fr)]"
            : "@4xl/report:grid-cols-[17rem_minmax(0,1fr)]",
        )}
      >
        <Card
          size="sm"
          variant="secondary"
          className={cn(
            "grid grid-cols-1 gap-1 @xs/report:grid-cols-2",
            cohorts ? "@5xl/report:grid-cols-1" : "@4xl/report:grid-cols-1",
          )}
          role="group"
          aria-label={t("help.metrics")}
        >
          {items.map(entry => {
            const item = entry.kpi;
            const selected = item.id === kpi.id;
            return (
              <button
                type="button"
                key={item.id}
                aria-pressed={selected}
                onClick={event => choose(item.id, event)}
                className={cn(
                  "ease-fluid focus-visible:outline-ring flex min-h-16 min-w-0 flex-col justify-center gap-1 rounded-lg px-3 py-2.5 text-start transition-[background-color,box-shadow,scale] duration-150 focus-visible:outline-2 motion-safe:active:scale-[0.985] motion-reduce:transition-none @xs/report:last:odd:col-span-full",
                  selected
                    ? "bg-card text-card-foreground ring-primary/40 shadow-sm ring-1 ring-inset"
                    : "hover:bg-accent hover:text-accent-foreground",
                )}
              >
                <span
                  className={cn(
                    "flex w-full items-center gap-2 text-sm font-medium",
                    !selected && "text-muted-foreground",
                  )}
                >
                  <MetricIcon id={item.id} />
                  <span className="flex-1">{label(`metrics.${item.id}`)}</span>
                  <CaretRightIcon
                    aria-hidden
                    className={cn(
                      "ease-fluid hidden size-3.5 transition-transform duration-200 motion-reduce:transition-none @4xl/report:block rtl:rotate-180",
                      selected
                        ? "translate-x-0.5"
                        : "-translate-x-0.5 opacity-40",
                    )}
                  />
                </span>
                <span className="flex w-full flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span className="text-xl font-semibold tracking-tight tabular-nums">
                    <Amount kpi={item} />
                  </span>
                  {item.current.value !== null ? (
                    <AnalyticsDelta
                      {...item}
                      polarity={
                        item.id === "dau_mau" ? "neutral" : item.polarity
                      }
                    />
                  ) : null}
                  <Trace item={entry} />
                </span>
              </button>
            );
          })}
        </Card>
        <div className="flex min-w-0 flex-col gap-3">
          <div
            key={kpi.id}
            className={cn("min-w-0", (animate || replay) && "report-reveal")}
          >
            {chart ? (
              <AnalyticsTrendPanel
                chart={chart}
                height={260}
                description={label(`definitions.${kpi.id}`)}
              />
            ) : distribution ? (
              <AnalyticsDistributionPanel distribution={distribution} />
            ) : (
              <Card>
                <CardContent className="flex flex-col gap-2">
                  <h2 className="text-base font-semibold">
                    {label(`metrics.${kpi.id}`)}
                  </h2>
                  <AnalyticsKpiBody kpi={kpi} />
                  <p className="text-muted-foreground max-w-prose leading-relaxed">
                    {label(`definitions.${kpi.id}`)}
                  </p>
                </CardContent>
              </Card>
            )}
          </div>
          {cohorts ? <Cohorts {...props} /> : null}
        </div>
      </div>
      <Panels
        charts={data.charts.filter(c => !items.some(item => item.chart === c))}
        distributions={data.distributions.filter(
          d => !items.some(item => item.distribution === d),
        )}
      />
    </>
  );
};
