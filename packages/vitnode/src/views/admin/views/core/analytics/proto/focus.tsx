import { cn } from "cn";
import { useTranslations } from "use-intl";

import { Card, CardContent } from "@/components/ui/card";

import type { LayoutProps } from "./report";

import { AnalyticsKpiBody } from "../kpi-cards";
import { useAnalyticsReport } from "../report-context";
import { Cohorts, MetricIcon, Panels } from "./report";

export const Focus = (props: LayoutProps) => {
  const { items, active, choose, animate, replay } = props;
  const { data, label } = useAnalyticsReport();
  const { kpi, chart, distribution } = active;
  const t = useTranslations("admin.analytics");
  const charts = chart
    ? [chart]
    : data.charts.filter(c => !items.some(item => item.chart === c));
  const distributions = distribution
    ? [distribution]
    : data.distributions.filter(
        d => !items.some(item => item.distribution === d),
      );
  return (
    <section className="flex min-w-0 flex-col gap-4">
      <div
        className="flex flex-wrap gap-1 border-b pb-2"
        role="group"
        aria-label={t("help.metrics")}
      >
        {items.map(({ kpi: item }) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={item === kpi}
            onClick={event => choose(item.id, event)}
            className="text-muted-foreground hover:text-foreground hover:bg-accent aria-pressed:bg-secondary aria-pressed:text-secondary-foreground ease-fluid focus-visible:outline-ring inline-flex min-h-9 items-center gap-2 rounded-lg px-3 py-1.5 text-start text-sm font-medium transition-[color,background-color,scale] duration-150 focus-visible:outline-2 motion-safe:active:scale-[0.97] motion-reduce:transition-none pointer-coarse:min-h-11"
          >
            <MetricIcon id={item.id} />
            {label(`metrics.${item.id}`)}
          </button>
        ))}
      </div>
      <div
        key={kpi.id}
        className={cn(
          "flex min-w-0 flex-col gap-4",
          (animate || replay) && "report-reveal",
        )}
        aria-live="polite"
      >
        <Card variant="secondary">
          <CardContent className="grid items-center gap-5 p-5 @2xl/report:grid-cols-[2fr_3fr] @3xl/report:p-7">
            <div className="flex min-w-0 flex-col items-start gap-1.5 [&>span:first-of-type>span:first-child]:text-4xl @3xl/report:[&>span:first-of-type>span:first-child]:text-5xl">
              <h2 className="text-base font-medium text-balance">
                {label(`metrics.${kpi.id}`)}
              </h2>
              <AnalyticsKpiBody kpi={kpi} />
            </div>
            <p className="text-muted-foreground max-w-prose text-base leading-relaxed text-pretty @2xl/report:border-s @2xl/report:ps-6">
              {label(`definitions.${kpi.id}`)}
            </p>
          </CardContent>
        </Card>
        <Panels charts={charts} distributions={distributions} />
      </div>
      <Cohorts {...props} />
    </section>
  );
};
