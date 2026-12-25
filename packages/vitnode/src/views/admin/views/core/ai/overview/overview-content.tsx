import type { AiOverviewPreset } from "@vitnode/api/lib/ai/overview-range";

import { CaretDownIcon, ChartBarIcon } from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import {
  AI_OVERVIEW_DEFAULT_PRESET,
  AI_OVERVIEW_PRESETS,
} from "@vitnode/api/lib/ai/overview-range";
import { cn } from "cn";
import {
  AnimatePresence,
  type TargetAndTransition,
  type Transition,
  useReducedMotion,
} from "motion/react";
import * as m from "motion/react-m";
import React from "react";
import { useTranslations } from "use-intl";

import type { DateRangeValue } from "@/components/ui/date-range-picker";

import { MotionFeatures } from "@/components/motion-features";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleTrigger,
  CollapsibleContent,
} from "@/components/ui/collapsible";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { SlidingNumber } from "@/components/ui/sliding-number";

import type { AdminAiOverview, AiOverviewSearch } from "../ai-query";
import type { AiOverviewMetric } from "./overview-metrics";

import { openAiSettings } from "../settings/open-settings";
import { AiOverviewBreakdown } from "./breakdown";
import { AiBudgetChart } from "./budget-chart";
import { AiBudgetRow } from "./budget-row";
import { AiDelta } from "./chart-parts";
import { useCompareLabel, useOverviewFormat } from "./overview-format";
import { AI_METRIC_SPEC, AI_OVERVIEW_METRICS } from "./overview-metrics";
import { AiRunningChart } from "./running-chart";
import { AiUsageRank } from "./usage-rank";
import {
  comparableValue,
  useUsageRows,
  type RankedMetric,
  type UsageGroup,
} from "./usage-rows";

const CHART_HIDDEN = { opacity: 0, y: 6 } satisfies TargetAndTransition;

const CHART_SHOWN = { opacity: 1, y: 0 } satisfies TargetAndTransition;

const CHART_EXIT = {
  opacity: 0,
  transition: { duration: 0.12, ease: "easeOut" },
  y: -4,
} satisfies TargetAndTransition;

const CHART_TRANSITION = {
  duration: 0.2,
  ease: [0.32, 0.72, 0, 1],
} satisfies Transition;

const toLocalDate = (day: string) => {
  const [year = 1970, month = 1, date = 1] = day.split("-").map(Number);

  return new Date(year, month - 1, date);
};

const toDay = (date: Date) =>
  [
    String(date.getFullYear()).padStart(4, "0"),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");

export const AiOverviewRangePicker = ({
  data,
  onChange,
}: {
  data: AdminAiOverview;
  onChange: (search: AiOverviewSearch) => void;
}) => {
  const t = useTranslations("admin.ai.overview.range");
  const today = toLocalDate(data.today);
  const first = data.firstDay ? toLocalDate(data.firstDay) : undefined;
  const presets = AI_OVERVIEW_PRESETS.map(key => ({ key, label: t(key) }));

  return (
    <DateRangePicker<AiOverviewPreset>
      activePreset={data.range.preset}
      aria-label={t("label")}
      disabledDays={
        first ? [{ after: today }, { before: first }] : { after: today }
      }
      endMonth={today}
      onChange={({ from, to }: DateRangeValue) => {
        onChange({ from: toDay(from), to: toDay(to) });
      }}
      onPresetSelect={preset => {
        onChange(
          preset === AI_OVERVIEW_DEFAULT_PRESET ? {} : { range: preset },
        );
      }}
      presets={presets}
      startMonth={first}
      value={{
        from: toLocalDate(data.range.start),
        to: toLocalDate(data.range.end),
      }}
    />
  );
};

const MetricPicker = ({
  compareLabel,
  data,
  metric,
  onChange,
}: {
  compareLabel: string;
  data: AdminAiOverview;
  metric: AiOverviewMetric;
  onChange: (metric: AiOverviewMetric) => void;
}) => {
  const t = useTranslations("admin.ai.overview.metrics");
  const formatter = useOverviewFormat();
  const tCost = useTranslations("admin.ai.cost");
  const usage = useTranslations("admin.ai.overview.usage");

  return (
    <div className="flex flex-col gap-2">
      <p className="text-muted-foreground text-xs" id="ai-overview-metrics">
        {data.compare.totals.operations
          ? t("hint", { compare: compareLabel })
          : usage("comparison")}
      </p>
      <div
        aria-labelledby="ai-overview-metrics"
        className="grid grid-cols-2 gap-2 @xl/usage:grid-cols-3 @4xl/usage:grid-cols-2"
        role="group"
      >
        {AI_OVERVIEW_METRICS.map(key => {
          const spec = AI_METRIC_SPEC[key];
          const current = comparableValue(key, data.range.totals);
          const previous = comparableValue(key, data.compare.totals);
          const active = key === metric;

          return (
            <button
              aria-pressed={active}
              className={cn(
                "focus-visible:ring-ring/50 flex min-w-0 cursor-pointer flex-col items-start gap-1 rounded-lg border p-2.5 text-start transition-[background-color,border-color,scale] duration-150 ease-out outline-none focus-visible:ring-3 motion-safe:active:scale-98 motion-reduce:transition-none",
                active
                  ? "border-primary/60 bg-primary/10 text-foreground"
                  : "hover:bg-accent hover:text-accent-foreground bg-card text-card-foreground border-border",
              )}
              key={key}
              onClick={() => {
                onChange(key);
              }}
              type="button"
            >
              <span className="text-muted-foreground text-xs">{t(key)}</span>
              <span className="text-base font-semibold tracking-tight tabular-nums @xl/usage:text-lg">
                {current === null ? (
                  data.range.totals.operations ? (
                    tCost("unknown")
                  ) : (
                    "—"
                  )
                ) : (
                  <SlidingNumber
                    formatter={formatter.numberFormat(spec.format, current)}
                    value={current}
                  />
                )}
              </span>
              {current !== null && previous !== null && previous !== 0 ? (
                <AiDelta
                  current={current}
                  previous={previous}
                  tone={spec.tone}
                />
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export const AiOverviewContent = ({
  data,
  describeAction,
  describeModel,
  onMonthChange,
}: {
  data: AdminAiOverview;
  describeAction: (key: string) => null | string;
  describeModel: (id: string) => null | string;
  onMonthChange: (month: string) => void;
}) => {
  const t = useTranslations("admin.ai.overview");
  const reduceMotion = useReducedMotion();
  const [rank, setRank] = React.useState<RankedMetric>("spend");
  const [metric, setMetric] = React.useState<AiOverviewMetric>("spend");
  const [group, setGroup] = React.useState<UsageGroup>("action");
  const rows = useUsageRows({ data, group, describeAction, describeModel });
  const [interacted, setInteracted] = React.useState(false);
  const chooseMetric = (next: AiOverviewMetric) => {
    setMetric(next);
    setInteracted(true);
  };

  const compareLabel = useCompareLabel(data);
  const metricLabel = t(`metrics.${metric}`);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {data.enabled ? null : (
        <Alert variant="warning">
          <AlertTitle>{t("disabled.title")}</AlertTitle>
          <AlertDescription>
            {t("disabled.desc")}{" "}
            <Link search={openAiSettings} to="/admin/core/ai">
              {t("disabled.link")}
            </Link>
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardContent>
          <AiBudgetRow data={data} onMonthChange={onMonthChange} />
        </CardContent>
      </Card>
      <section
        className="@container/usage flex min-w-0 scroll-mt-4 flex-col gap-4"
        id="usage"
      >
        <AiUsageRank
          data={data}
          rows={rows}
          group={group}
          onGroupChange={setGroup}
          metric={rank}
          onMetricChange={next => {
            setRank(next);
            chooseMetric(next);
          }}
        />
        <Collapsible render={<Card />}>
          <h3>
            <CollapsibleTrigger className="group/source hover:bg-accent hover:text-accent-foreground focus-visible:ring-ring flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-lg px-3 text-start text-sm font-semibold transition-colors focus-visible:ring-2">
              <ChartBarIcon
                className="text-primary size-4"
                weight="duotone"
                aria-hidden
              />
              {t("usage.source")}
              <CaretDownIcon
                aria-hidden
                className="ms-auto size-4 transition-transform duration-200 group-aria-expanded/source:rotate-180 motion-reduce:transition-none"
              />
            </CollapsibleTrigger>
          </h3>
          <CollapsibleContent className="ease-fluid h-(--collapsible-panel-height) overflow-clip transition-[height,opacity] duration-200 data-ending-style:h-0 data-ending-style:opacity-0 data-starting-style:h-0 data-starting-style:opacity-0 motion-reduce:transition-none">
            <CardContent className="flex flex-col gap-5">
              <div className="grid min-w-0 items-center gap-5 @4xl/usage:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                <MetricPicker
                  compareLabel={compareLabel}
                  data={data}
                  metric={metric}
                  onChange={chooseMetric}
                />
                <section aria-label={metricLabel} className="min-w-0">
                  <MotionFeatures>
                    <AnimatePresence initial={false} mode="wait">
                      <m.div
                        animate={CHART_SHOWN}
                        exit={reduceMotion ? undefined : CHART_EXIT}
                        initial={reduceMotion ? false : CHART_HIDDEN}
                        key={metric}
                        transition={CHART_TRANSITION}
                      >
                        {metric === "spend" ? (
                          <AiBudgetChart data={data} entrance={interacted} />
                        ) : (
                          <AiRunningChart
                            compareLabel={compareLabel}
                            data={data}
                            entrance={interacted}
                            metric={metric}
                            metricLabel={metricLabel}
                          />
                        )}
                      </m.div>
                    </AnimatePresence>
                  </MotionFeatures>
                </section>
              </div>
              <AiOverviewBreakdown
                metric={metric}
                group={group}
                onGroupChange={setGroup}
                rows={rows}
                compareLabel={compareLabel}
              />
            </CardContent>
          </CollapsibleContent>
        </Collapsible>
      </section>
    </div>
  );
};
