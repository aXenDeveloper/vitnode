import type { AnalyticsChart } from "@vitnode/api/lib/analytics/contract";

import { barY, defineChart, dot, lineY } from "@tanstack/charts";
import { crosshair } from "@tanstack/charts/crosshair";
import { decorative } from "@tanstack/charts/mark/decorative";
import { motion as chartMotion } from "@tanstack/charts/motion";
import { RendererChart } from "@tanstack/charts/react/tooltip";
import { scaleBand } from "@tanstack/charts/scales/band";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";
import { useReducedMotion } from "motion/react";
import React from "react";
import { useTranslations } from "use-intl";

import { ChartContainer } from "@/components/ui/chart";
import { chartTooltipMotion } from "@/components/ui/chart-utils";

import type { AnalyticsChartRow, AnalyticsPoint } from "./chart-model";

import {
  analyticsPoints,
  analyticsRowValues,
  analyticsSeriesKey,
  chartAxis,
  chartLabelIndexes,
  previousTotals,
} from "./chart-model";
import { compareAnalyticsValues } from "./compare";
import { useAnalyticsFormat, useAnalyticsText } from "./format";
import { useAnalyticsReport } from "./report-context";

export const PREVIOUS_COLOR = "var(--muted-foreground)";

const subscribeNever = () => () => undefined;

/** Average width of a character on the axis, to space its labels evenly. */
const TICK_CHARACTER = 6.5;
/** The y-axis labels and the chart's own margins. */
const AXIS_GUTTER = 64;

/** A mark as the chart draws it: a bar, a striped bar, a line or the dashed line before. */
export const TrendSwatch = ({
  color,
  mark = "bar",
}: {
  color: string;
  mark?: "bar" | "dashed" | "line" | "striped";
}) =>
  mark === "dashed" || mark === "line" ? (
    <svg aria-hidden="true" className="h-2.5 w-4 shrink-0" viewBox="0 0 16 10">
      <line
        stroke={color}
        strokeDasharray={mark === "dashed" ? "4 2" : undefined}
        strokeWidth="2"
        x1="0"
        x2="16"
        y1="5"
        y2="5"
      />
    </svg>
  ) : (
    <span
      aria-hidden
      className="size-3 shrink-0 rounded-xs border"
      style={{
        backgroundColor: color,
        backgroundImage:
          mark === "striped"
            ? "repeating-linear-gradient(135deg, transparent 0 2px, var(--card) 2px 3.5px)"
            : undefined,
        borderColor: color,
      }}
    />
  );

const TrendTooltip = ({
  isStacked,
  row,
  series,
}: {
  isStacked: boolean;
  row: AnalyticsChartRow;
  series: AnalyticsChart["series"];
}) => {
  const t = useTranslations("admin.analytics.chart");
  const format = useAnalyticsFormat();
  const text = useAnalyticsText();
  const { data, isStriped, seriesColor, seriesLabel } = useAnalyticsReport();
  const { grain } = data.filters;

  return (
    <div className="bg-popover text-popover-foreground ring-border grid max-w-72 min-w-52 gap-2 rounded-lg px-3 py-2.5 text-xs leading-snug shadow-lg ring-1">
      <span className="font-medium">
        {format.bucketTitle(row.bucket, grain)}
        {row.bucket.partial ? (
          <span className="text-muted-foreground font-normal">
            {" "}
            {t("partial")}
          </span>
        ) : null}
      </span>
      {series.map(item => {
        const key = analyticsSeriesKey(item);
        const { current, previous } = analyticsRowValues(row, key);
        const change = compareAnalyticsValues({ ...item, current, previous });

        return (
          <div
            className="grid grid-cols-[1rem_1fr_auto] items-center gap-x-2 gap-y-0.5"
            key={key}
          >
            <TrendSwatch
              color={seriesColor(item)}
              mark={isStacked ? (isStriped(item) ? "striped" : "bar") : "line"}
            />
            <span className="text-muted-foreground truncate">
              {seriesLabel(item)}
            </span>
            <span className="text-foreground ps-3 text-end font-medium tabular-nums">
              {text.value(item.unit, current)}
            </span>
            {current.value === null ? (
              <span className="text-muted-foreground col-span-2 col-start-2">
                {text.reason(current.reason)}
              </span>
            ) : null}
            {previous && row.previousBucket ? (
              <>
                {series.length === 1 ? (
                  <TrendSwatch color={PREVIOUS_COLOR} mark="dashed" />
                ) : null}
                <span className="text-muted-foreground col-start-2">
                  {format.bucketTitle(row.previousBucket, grain)}
                </span>
                <span className="text-foreground ps-3 text-end tabular-nums">
                  {text.value(item.unit, previous)}
                </span>
                <span className="text-muted-foreground col-start-2">
                  {t("difference")}
                </span>
                <span className="text-foreground ps-3 text-end tabular-nums">
                  {text.change(change, item.unit)}
                </span>
              </>
            ) : null}
          </div>
        );
      })}
    </div>
  );
};

/**
 * The selected period over the one before: solid over dashed. Several sources
 * stack as bars, because they add up; several metrics stay separate lines.
 */
export const AnalyticsTrendChart = ({
  description,
  height = 300,
  isStacked = false,
  rows,
  series,
  showPrevious,
  title,
}: {
  description: string;
  height?: number;
  isStacked?: boolean;
  rows: AnalyticsChartRow[];
  series: AnalyticsChart["series"];
  /** Draw the period before. The tooltip and table have it either way. */
  showPrevious: boolean;
  title: string;
}) => {
  const format = useAnalyticsFormat();
  const { data, isStriped, seriesColor } = useAnalyticsReport();
  const { grain } = data.filters;
  const patternId = React.useId();
  const reduced = useReducedMotion();
  const hydrated = React.useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
  const renderer = React.useMemo(
    () =>
      chartMotion({
        initial: false,
        transition: { duration: reduced ? 0 : 250, type: "tween" },
      }),
    [reduced],
  );

  const definition = React.useMemo(() => {
    const isSingle = series.length === 1;
    const unit = series[0]?.unit ?? "count";
    const lines = series.map(item => {
      const key = analyticsSeriesKey(item);

      return {
        color: seriesColor(item),
        current: analyticsPoints(rows, key),
        isStriped: isStriped(item),
        key,
        previous: showPrevious ? analyticsPoints(rows, key, "previous") : [],
      };
    });
    const lineOf = new Map(lines.map(line => [line.key, line]));
    const dashed = (id: string, points: AnalyticsPoint[], stroke: string) =>
      decorative(
        lineY(points, {
          id,
          stroke,
          strokeDasharray: "4 4",
          strokeWidth: 1.5,
          x: "key",
          y: "value",
        }),
      );

    // A line's factory scale starts at its lowest value, which would make a
    // small change look like a large one.
    const drawn = isStacked
      ? [
          ...rows.map(row =>
            lines.reduce(
              (sum, { key }) => sum + (row.values[key]?.current.value ?? 0),
              0,
            ),
          ),
          ...(showPrevious
            ? previousTotals(
                rows,
                lines.map(({ key }) => key),
              ).map(({ value }) => value ?? 0)
            : []),
        ]
      : lines.flatMap(({ current, previous }) =>
          [...current, ...previous].map(({ value }) => value ?? 0),
        );
    const yAxis = chartAxis(Math.max(0, ...drawn), unit === "count");
    const ticks = rows.map(row => format.bucketTick(row.bucket, grain));
    const labels = new Map(rows.map((row, index) => [row.key, ticks[index]]));

    return defineChart({
      chart: ({ width }) => ({
        marks: isStacked
          ? [
              barY(
                lines.flatMap(({ current }) => current),
                {
                  fill: ({ seriesKey }) => {
                    const item = lineOf.get(seriesKey);

                    return item?.isStriped
                      ? `url(#${patternId}-${lines.indexOf(item)})`
                      : (item?.color ?? PREVIOUS_COLOR);
                  },
                  id: "current",
                  maxThickness: 24,
                  // Stripes are part surface, so their edge is the color.
                  stroke: ({ seriesKey }) => {
                    const item = lineOf.get(seriesKey);

                    return item?.isStriped
                      ? item.color
                      : "var(--ts-chart-tooltip-background)";
                  },
                  strokeWidth: 1,
                  x: "key",
                  y: "value",
                  z: "seriesKey",
                },
              ),
              dashed(
                "previous",
                showPrevious
                  ? previousTotals(
                      rows,
                      lines.map(({ key }) => key),
                    )
                  : [],
                PREVIOUS_COLOR,
              ),
            ]
          : [
              crosshair({
                motion: { transition: chartTooltipMotion },
                x: { stroke: "var(--border)", strokeWidth: 1 },
                y: false,
              }),
              ...lines.map(({ color, key, previous }) =>
                dashed(
                  `previous-${key}`,
                  previous,
                  isSingle ? PREVIOUS_COLOR : color,
                ),
              ),
              ...lines.map(({ color, current, key }) =>
                lineY(current, {
                  id: `current-${key}`,
                  stroke: color,
                  strokeWidth: 2,
                  x: "key",
                  y: "value",
                  z: "seriesKey",
                }),
              ),
              ...lines.map(({ color, current, key }) =>
                decorative(
                  dot(
                    current.filter(({ isMarked }) => isMarked),
                    {
                      fill: "var(--ts-chart-tooltip-background)",
                      id: `marked-${key}`,
                      r: 3.5,
                      stroke: color,
                      strokeWidth: 2,
                      x: "key",
                      y: "value",
                    },
                  ),
                ),
              ),
            ],
        scales: {
          x: {
            scale: () => scaleBand().padding(0.2),
            axis: {
              line: false,
              tickLabels: { opacity: 1 },
              ticks: {
                format: (key: string) => labels.get(key) ?? "",
                size: 0,
                values: chartLabelIndexes(
                  ticks.map(tick => tick.length * TICK_CHARACTER),
                  width - AXIS_GUTTER,
                ).flatMap(index => rows[index]?.key ?? []),
              },
            },
          },
          y: {
            scale: scaleLinear().domain([0, yAxis.max]),
            grid: true,
            axis: {
              line: false,
              tickLabels: { opacity: 1 },
              ticks: {
                format: format.axis(unit),
                size: 0,
                values: yAxis.ticks,
              },
            },
          },
        },
      }),
      focus: "group-x",
      focusRing: isStacked
        ? false
        : {
            fill: isSingle ? lines[0]?.color : undefined,
            radius: 4,
            stroke: "var(--card)",
            strokeWidth: 2,
          },
      maxFocusDistance: Number.POSITIVE_INFINITY,
      tooltip: {
        anchor: "point",
        motion: chartTooltipMotion,
        offset: 12,
        placement: "top",
        portal,
        use: tooltip,
      },
    });
  }, [
    format,
    grain,
    isStacked,
    isStriped,
    patternId,
    rows,
    series,
    seriesColor,
    showPrevious,
  ]);

  return (
    <ChartContainer config={{}}>
      {isStacked ? (
        <svg aria-hidden className="absolute size-0">
          <defs>
            {series.map((item, index) =>
              isStriped(item) ? (
                <pattern
                  height="6"
                  id={`${patternId}-${index}`}
                  key={analyticsSeriesKey(item)}
                  patternTransform="rotate(45)"
                  patternUnits="userSpaceOnUse"
                  width="6"
                >
                  <rect fill={seriesColor(item)} height="6" width="6" />
                  <rect fill="var(--card)" height="6" width="2" />
                </pattern>
              ) : null,
            )}
          </defs>
        </svg>
      ) : null}
      {hydrated ? (
        <RendererChart
          ariaDescription={description}
          ariaLabel={title}
          definition={definition}
          height={height}
          renderer={renderer}
          renderTooltipBody={({ primaryPoint }) =>
            primaryPoint ? (
              <TrendTooltip
                isStacked={isStacked}
                row={primaryPoint.datum.row}
                series={series}
              />
            ) : null
          }
        />
      ) : (
        <div aria-hidden="true" style={{ height }} />
      )}
    </ChartContainer>
  );
};
