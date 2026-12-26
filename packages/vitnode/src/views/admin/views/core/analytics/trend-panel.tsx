import type { AnalyticsChart } from "@vitnode/api/lib/analytics/contract";

import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import type { ChartImageContent } from "./chart-image/model";

import {
  analyticsChartRows,
  analyticsChartState,
  analyticsMissingReason,
  analyticsPoints,
  analyticsRowValues,
  analyticsSeriesKey,
  EMPTY_VALUE,
  previousTotals,
} from "./chart-model";
import { compareAnalyticsValues } from "./compare";
import { AnalyticsDataTable, AnalyticsTableValue } from "./data-table";
import { useAnalyticsFormat, useAnalyticsText } from "./format";
import { AnalyticsPanel } from "./panel";
import { useAnalyticsReport } from "./report-context";
import {
  AnalyticsTrendChart,
  PREVIOUS_COLOR,
  TrendSwatch,
} from "./trend-chart";

/** Stands in for a chart with nothing to draw, at the height it would have. */
export const AnalyticsPanelMessage = ({
  children,
  height = 200,
}: {
  children: React.ReactNode;
  height?: number;
}) => (
  <p
    className="text-muted-foreground grid flex-1 place-items-center px-4 text-center text-sm text-balance"
    style={{ minHeight: height }}
  >
    {children}
  </p>
);

const SeriesToggles = ({
  chart,
  hidden,
  onChange,
}: {
  chart: AnalyticsChart;
  hidden: ReadonlySet<string>;
  onChange: (hidden: ReadonlySet<string>) => void;
}) => {
  const t = useTranslations("admin.analytics.chart");
  const { isStriped, seriesColor, seriesLabel } = useAnalyticsReport();
  const shown = chart.series.filter(
    item => !hidden.has(analyticsSeriesKey(item)),
  );

  return (
    <div
      aria-label={t("series")}
      className="-ms-2.5 flex flex-wrap items-center gap-1"
      role="group"
    >
      {chart.series.map(item => {
        const key = analyticsSeriesKey(item);
        const isShown = !hidden.has(key);
        // The last one stays: a chart of nothing helps nobody.
        const isLocked = isShown && shown.length === 1;

        return (
          <button
            aria-disabled={isLocked || undefined}
            aria-pressed={isShown}
            className={cn(
              "focus-visible:outline-ring relative inline-flex h-8 items-center gap-2 rounded-md px-2.5 text-xs font-medium transition-colors duration-150 ease-out focus-visible:outline-2 motion-reduce:transition-none pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-1.5",
              isShown
                ? "text-foreground"
                : "text-muted-foreground line-through decoration-1",
              isLocked ? "cursor-default" : "hover:bg-accent",
            )}
            key={key}
            onClick={() => {
              if (isLocked) return;
              const next = new Set(hidden);
              if (!next.delete(key)) next.add(key);
              onChange(next);
            }}
            type="button"
          >
            <TrendSwatch
              color={isShown ? seriesColor(item) : "var(--border)"}
              mark={isStriped(item) ? "striped" : item.source ? "bar" : "line"}
            />
            {seriesLabel(item)}
          </button>
        );
      })}
    </div>
  );
};

/** One of the report's trend charts, with its legend, notes, table and image. */
export const AnalyticsTrendPanel = ({
  chart,
  className,
  description,
  height,
  lead,
  link,
}: {
  chart: AnalyticsChart;
  className?: string;
  description?: React.ReactNode;
  height?: number;
  /** Rendered on the card's frame above its title. */
  lead?: React.ReactNode;
  /** Where the metric is told in full. */
  link?: React.ReactNode;
}) => {
  const t = useTranslations("admin.analytics");
  const format = useAnalyticsFormat();
  const text = useAnalyticsText();
  const {
    data,
    plugin,
    label: panelLabel,
    isStriped,
    seriesColor,
    seriesLabel,
  } = useAnalyticsReport();
  const { grain } = data.filters;
  const [hidden, setHidden] = React.useState<ReadonlySet<string>>(new Set());
  const title =
    !plugin && chart.id === "stickiness"
      ? t("charts.stickiness")
      : !plugin && chart.id === "active"
        ? t(chart.series.length > 1 ? "chart.active_all" : "chart.active_daily")
        : t(`chart.per.${grain}`, { name: panelLabel(`charts.${chart.id}`) });

  const rows = React.useMemo(() => analyticsChartRows(chart), [chart]);
  const series = React.useMemo(
    () => chart.series.filter(item => !hidden.has(analyticsSeriesKey(item))),
    [chart.series, hidden],
  );
  const isMulti = chart.series.length > 1;
  const isStacked = isMulti && chart.series.every(({ source }) => source);
  const state = analyticsChartState(series);
  const hasPrevious =
    chart.overlay === "aligned" &&
    series.some(({ previous }) =>
      previous?.some(({ value }) => value !== null),
    );
  const showPrevious = hasPrevious && (isStacked || series.length === 1);
  const rangeLabel = format.range(data.range);
  const previousLabel = data.previousRange
    ? format.range(data.previousRange)
    : null;

  const legend = [
    ...(isMulti
      ? series.map(item => ({
          color: seriesColor(item),
          label: seriesLabel(item),
          style: isStriped(item) ? ("striped" as const) : ("solid" as const),
        }))
      : series.map(item => ({
          color: seriesColor(item),
          label: rangeLabel,
          style: "solid" as const,
        }))),
    ...(showPrevious && previousLabel
      ? [
          {
            color: PREVIOUS_COLOR,
            label: isStacked
              ? t("chart.previous_all_range", { range: previousLabel })
              : previousLabel,
            style: "dashed" as const,
          },
        ]
      : []),
  ];

  const buildImage = (): ChartImageContent => {
    const unit = series[0]?.unit ?? "count";

    return {
      legend,
      plot: {
        formatValue: format.axis(unit),
        kind: "trend",
        labels: rows.map(({ bucket }) => format.bucketTick(bucket, grain)),
        series: [
          ...series.map(item => {
            const points = analyticsPoints(rows, analyticsSeriesKey(item));

            return {
              color: seriesColor(item),
              isStriped: isStacked && isStriped(item),
              kind: isStacked ? ("bar" as const) : ("line" as const),
              marked: points.map(({ isMarked }) => isMarked),
              style: "solid" as const,
              values: points.map(({ value }) => value),
            };
          }),
          ...(showPrevious
            ? isStacked
              ? [
                  {
                    color: PREVIOUS_COLOR,
                    kind: "line" as const,
                    style: "dashed" as const,
                    values: previousTotals(
                      rows,
                      series.map(analyticsSeriesKey),
                    ).map(({ value }) => value),
                  },
                ]
              : series.map(item => ({
                  color: isMulti ? seriesColor(item) : PREVIOUS_COLOR,
                  kind: "line" as const,
                  style: "dashed" as const,
                  values: analyticsPoints(
                    rows,
                    analyticsSeriesKey(item),
                    "previous",
                  ).map(({ value }) => value),
                }))
            : []),
        ],
      },
      unit: panelLabel(`units.${chart.id}`),
    };
  };

  const withPrevious = chart.overlay === "aligned";
  const table = (
    <AnalyticsDataTable
      columns={[
        t(`table.${grain}`),
        ...series.flatMap(item => {
          const label = isMulti ? seriesLabel(item) : t("table.value");

          return withPrevious
            ? [
                label,
                isMulti
                  ? t("table.previous_of", { name: label })
                  : t("table.previous"),
                isMulti
                  ? t("table.change_of", { name: label })
                  : t("table.change"),
              ]
            : [label];
        }),
        ...(withPrevious ? [t("table.compared_with")] : []),
      ]}
      label={t("table.label", { title })}
      rows={rows.map(row => ({
        cells: [
          ...series.flatMap(item => {
            const { current, previous } = analyticsRowValues(
              row,
              analyticsSeriesKey(item),
            );
            const value = (
              <AnalyticsTableValue unit={item.unit} value={current} />
            );
            if (!withPrevious) return [value];

            return [
              value,
              <AnalyticsTableValue
                key="previous"
                unit={item.unit}
                value={previous ?? EMPTY_VALUE}
              />,
              text.change(
                compareAnalyticsValues({ ...item, current, previous }),
                item.unit,
              ),
            ];
          }),
          ...(withPrevious && row.previousBucket
            ? [format.bucketTitle(row.previousBucket, grain)]
            : []),
        ],
        key: row.key,
        title: (
          <>
            {format.bucketTitle(row.bucket, grain)}
            {row.bucket.partial ? (
              <span className="text-muted-foreground">
                {" "}
                {t("chart.partial")}
              </span>
            ) : null}
          </>
        ),
      }))}
    />
  );

  const notes = [
    grain !== "day" && chart.overlay === "misaligned"
      ? t(`notes.misaligned.${grain}`)
      : null,
    grain !== "day" && rows.some(({ bucket }) => bucket.partial)
      ? t(isStacked ? `notes.partial_bars.${grain}` : `notes.partial.${grain}`)
      : null,
    grain !== "day" && chart.sampling === "last"
      ? t(`notes.last.${grain}`)
      : null,
    chart.sampling === "distinct" || (!plugin && chart.id === "active")
      ? t("notes.distinct")
      : null,
    hasPrevious && !showPrevious ? t("notes.one_line") : null,
  ];

  return (
    <AnalyticsPanel
      buildImage={state === "unknown" ? undefined : buildImage}
      className={className}
      description={
        description ??
        (!plugin && chart.id === "stickiness"
          ? t("chart.stickiness")
          : undefined)
      }
      id={chart.id}
      lead={lead}
      notes={state === "ready" ? notes : []}
      table={state === "unknown" ? undefined : table}
      title={title}
    >
      {isMulti ? (
        <SeriesToggles chart={chart} hidden={hidden} onChange={setHidden} />
      ) : null}
      {state === "ready" ? (
        <>
          <AnalyticsTrendChart
            description={
              previousLabel && showPrevious
                ? t("chart.description_compared", {
                    previous: previousLabel,
                    range: rangeLabel,
                  })
                : t("chart.description", { range: rangeLabel })
            }
            height={height}
            isStacked={isStacked}
            rows={rows}
            series={series}
            showPrevious={showPrevious}
            title={title}
          />
          {!isMulti || showPrevious || link ? (
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <TrendLegend
                items={legend
                  .filter(({ style }) => style === "dashed" || !isMulti)
                  .map(item => ({
                    ...item,
                    label: t(
                      item.style !== "dashed"
                        ? "chart.this_period"
                        : isStacked
                          ? "chart.previous_all"
                          : "chart.previous_period",
                    ),
                  }))}
              />
              {link}
            </div>
          ) : null}
        </>
      ) : (
        <AnalyticsPanelMessage height={height}>
          {state === "empty"
            ? panelLabel(`empty.${chart.id}`)
            : text.reason(analyticsMissingReason(series))}
        </AnalyticsPanelMessage>
      )}
    </AnalyticsPanel>
  );
};

const TrendLegend = ({
  items,
}: {
  items: {
    color: string;
    label: string;
    style: "dashed" | "solid" | "striped";
  }[];
}) =>
  items.length > 0 ? (
    <ul className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
      {items.map(({ color, label, style }) => (
        <li className="flex items-center gap-1.5" key={label}>
          <TrendSwatch
            color={color}
            mark={style === "dashed" ? "dashed" : "line"}
          />
          {label}
        </li>
      ))}
    </ul>
  ) : null;
