import { ChartBarIcon, ChartLineUpIcon } from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import React from "react";
import { useTranslations } from "use-intl";

import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { CompactBreakdown } from "@/components/ui/compact-breakdown";
import { EmptyMessage } from "@/components/ui/empty";
import { SlidingNumber } from "@/components/ui/sliding-number";
import { SpendBreakdown } from "@/components/ui/spend-breakdown";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

import type { AdminAiOverview, AiUsageDay } from "../ai-query";

import { useOverviewFormat } from "./overview-format";
import { AI_METRIC_SPEC, metricValue } from "./overview-metrics";
import {
  comparableValue,
  hasNoPrice,
  USAGE_COLORS,
  type UsageGroup,
  type RankedMetric,
  type UsageRow,
} from "./usage-rows";

const rankedMetrics = ["spend", "runs", "tokens"] as const;

const DailyUsage = ({
  days,
  metric,
}: {
  days: AiUsageDay[];
  metric: RankedMetric;
}) => {
  const t = useTranslations("admin.ai");
  const fmt = useOverviewFormat();
  const gradient = React.useId();
  const key = AI_METRIC_SPEC[metric].format;
  const [picked, pick] = React.useState<number>();
  const index = Math.min(picked ?? days.length - 1, days.length - 1);
  const day = days[index];
  const { segments, peak } = React.useMemo(() => {
    const values = days.map(d => comparableValue(metric, d));
    const peak =
      values.reduce<number>((max, n) => Math.max(max, n ?? 0), 0) || 1;
    // Leave gaps for days with unpriced runs. A zero is a measured value.
    const segments: { first: number; last: number; points: string[] }[] = [];
    for (const [i, n] of values.entries()) {
      if (n === null) continue;
      const x = values.length === 1 ? 50 : (100 * i) / (values.length - 1);
      const point = `${x},${94 - (88 * n) / peak}`;
      const previous = segments.at(-1);
      if (previous && values[i - 1] !== null) {
        previous.last = x;
        previous.points.push(point);
      } else segments.push({ first: x, last: x, points: [point] });
    }
    return { segments, peak };
  }, [days, metric]);
  if (!day) return null;
  const n = metricValue(metric, day);
  const missing = metric === "spend" && hasNoPrice(day);
  const x = days.length === 1 ? 50 : (100 * index) / (days.length - 1);
  const y = 94 - (88 * n) / peak;
  return (
    <Card>
      <CardHeader className="min-h-12">
        <CardTitle render={<h3 />}>
          {t("overview.usage.daily", {
            metric: t(`overview.metrics.${metric}`),
          })}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
          <span>{fmt.dayLong(day.day)}</span>
          <span className="font-semibold tabular-nums">
            {missing ? (
              t("cost.unknown")
            ) : (
              <SlidingNumber formatter={fmt.numberFormat(key, n)} value={n} />
            )}
          </span>
        </div>
        <div
          dir="ltr"
          className="focus-within:ring-ring relative mx-1 min-h-40 flex-1 rounded-sm focus-within:ring-2"
        >
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden
            className="absolute inset-0 size-full overflow-visible"
          >
            <defs>
              <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
                <stop stopColor="var(--chart-1)" stopOpacity=".3" />
                <stop offset="1" stopColor="var(--chart-1)" stopOpacity=".01" />
              </linearGradient>
            </defs>
            {[6, 28, 50, 72, 94].map(h => (
              <line
                key={h}
                x1={0}
                x2={100}
                y1={h}
                y2={h}
                stroke="var(--border)"
                strokeDasharray="3 4"
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {segments.map(({ first, last, points }) => (
              <g key={first}>
                <polygon
                  fill={`url(#${gradient})`}
                  points={`${first},100 ${points.join(" ")} ${last},100`}
                />
                <polyline
                  stroke="var(--chart-1)"
                  strokeWidth={points.length === 1 ? 4 : 2}
                  fill="none"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                  points={
                    points.length === 1
                      ? points[0] + " " + points[0]
                      : points.join(" ")
                  }
                />
              </g>
            ))}
          </svg>
          <span
            aria-hidden
            className="border-foreground/30 pointer-events-none absolute inset-y-0 border-s"
            style={{ left: `${x}%` }}
          />
          <span
            aria-hidden
            hidden={missing}
            className="bg-chart-1 ring-popover pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2"
            style={{ left: `${x}%`, top: `${y}%` }}
          />
          <input
            type="range"
            min={0}
            max={days.length - 1}
            value={index}
            aria-label={t("overview.usage.inspect")}
            aria-valuetext={
              fmt.dayLong(day.day) +
              " · " +
              (missing ? t("cost.unknown") : fmt.metric(key)(n))
            }
            className="absolute inset-0 size-full cursor-crosshair opacity-0"
            onChange={event => pick(Number(event.target.value))}
            onPointerMove={event => {
              if (event.pointerType !== "mouse") return;
              const rect = event.currentTarget.getBoundingClientRect();
              const position = Math.min(
                1,
                Math.max(0, (event.clientX - rect.left) / rect.width),
              );
              pick(Math.round(position * (days.length - 1)));
            }}
          />
        </div>
        <div className="text-muted-foreground flex justify-between text-xs">
          <span>{fmt.day(days[0].day)}</span>
          {days.length > 1 ? (
            <span>{fmt.day(days[days.length - 1].day)}</span>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
};

export const AiUsageRank = ({
  data,
  rows,
  group,
  onGroupChange,
  metric,
  onMetricChange,
}: {
  data: AdminAiOverview;
  rows: UsageRow[];
  group: UsageGroup;
  onGroupChange: (next: UsageGroup) => void;
  metric: RankedMetric;
  onMetricChange: (next: RankedMetric) => void;
}) => {
  const t = useTranslations("admin.ai");
  const fmt = useOverviewFormat();
  const spendTitleId = React.useId();
  const { range } = data;
  const items = React.useMemo(() => {
    const ranked = rows
      .flatMap(row => {
        const value = comparableValue(metric, row.current);
        return value === null || !row.current.operations
          ? []
          : [{ id: row.key, label: row.title ?? row.key, value }];
      })
      .toSorted((a, b) => b.value - a.value);
    const limit = USAGE_COLORS.length;
    if (ranked.length > limit) {
      const rest = ranked.splice(limit - 1);
      ranked.push({
        id: "other",
        label: t("overview.breakdown.other", { count: rest.length }),
        value: rest.reduce((sum, row) => sum + row.value, 0),
      });
    }
    return ranked.map((item, i) => ({ ...item, color: USAGE_COLORS[i] }));
  }, [rows, metric, t]);
  const total = metricValue(metric, range.totals);
  const smallest = items.reduce(
    (min, item) => (item.value > 0 ? Math.min(min, item.value) : min),
    total,
  );
  const unpriced = range.totals.operations - range.totals.knownOperations;
  const periods = [
    { id: "action", label: t("overview.breakdown.by_action") },
    { id: "model", label: t("overview.breakdown.by_model") },
  ];
  const missing = metric === "spend" && hasNoPrice(range.totals);
  const note =
    unpriced > 0 ? (
      <span className="text-muted-foreground text-xs leading-relaxed text-pretty">
        {t("overview.breakdown.unpriced", { count: unpriced })}{" "}
        <Link
          className="text-foreground whitespace-nowrap underline-offset-4 hover:underline"
          to="/admin/core/ai/actions"
        >
          {t("overview.breakdown.add_price")}
        </Link>
      </span>
    ) : null;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-balance">
          <ChartLineUpIcon
            aria-hidden
            weight="duotone"
            className="text-primary size-5"
          />
          {t("overview.usage.title")}
        </h2>
        <Tabs
          value={metric}
          onValueChange={(v: unknown) => {
            const next = rankedMetrics.find(k => k === v);
            if (next) onMetricChange(next);
          }}
        >
          <TabsList aria-label={t("overview.usage.title")}>
            {rankedMetrics.map(k => (
              <TabsTrigger key={k} value={k}>
                {t(`overview.metrics.${k}`)}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>
      {range.totals.operations ? (
        <div className="grid min-w-0 gap-4 @4xl/usage:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          {missing ? (
            <Card>
              <CardHeader>
                <CardTitle>{t("overview.usage.known")}</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <strong className="text-xl">{t("cost.unknown")}</strong>
                {note}
              </CardContent>
            </Card>
          ) : metric === "spend" ? (
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle id={spendTitleId} render={<h3 />}>
                    {t("overview.usage.known")}
                  </CardTitle>
                  <ToggleGroup
                    aria-label={t("overview.breakdown.split")}
                    className="max-w-full flex-wrap"
                    onValueChange={([next]) => {
                      if (next === "action" || next === "model")
                        onGroupChange(next);
                    }}
                    size="sm"
                    value={[group]}
                  >
                    {periods.map(({ id, label }) => (
                      <ToggleGroupItem key={id} value={id}>
                        {label}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                </div>
              </CardHeader>
              <CardContent>
                <SpendBreakdown
                  aria-labelledby={spendTitleId}
                  caption={fmt.range(range.start, range.end)}
                  emptyLabel={t("overview.breakdown.empty")}
                  formatter={fmt.numberFormat("usd", smallest)}
                  items={items}
                />
              </CardContent>
              {note && <CardFooter>{note}</CardFooter>}
            </Card>
          ) : (
            <CompactBreakdown
              className="max-w-none"
              title={t(`overview.metrics.${metric}`)}
              totalLabel={fmt.range(range.start, range.end)}
              formatter={fmt.numberFormat(
                AI_METRIC_SPEC[metric].format,
                smallest,
              )}
              items={items}
              period={group}
              periodLabel={t("overview.breakdown.split")}
              periods={periods}
              onPeriodChange={v =>
                onGroupChange(v === "model" ? "model" : "action")
              }
              footer={note}
            />
          )}
          <DailyUsage
            days={range.days}
            key={range.start + range.end}
            metric={metric}
          />
        </div>
      ) : (
        <Card>
          <CardContent>
            <EmptyMessage
              illustration="chart"
              icon={<ChartBarIcon aria-hidden weight="duotone" />}
            >
              {t("overview.breakdown.empty")}
            </EmptyMessage>
          </CardContent>
        </Card>
      )}
    </>
  );
};
