import type { ChartPoint, ChartTooltipBodyContext } from "@tanstack/charts";

import { cn } from "cn";
import React from "react";
import { useLocale } from "use-intl";

import { chartColorKeys } from "./chart-utils";

// Format: { THEME_NAME: CSS_SELECTOR }
const THEMES = { light: "", dark: ".dark" } as const;

/**
 * Each series' label, icon and color, keyed by the series key. Give a `color`
 * or a `theme` with a `light` and a `dark` color; each becomes the CSS variable
 * `--color-<key>` inside the chart.
 */
export type ChartConfig = Record<
  string,
  (
    | { color?: never; theme: Record<keyof typeof THEMES, string> }
    | { color?: string; theme?: never }
  ) & {
    icon?: React.ComponentType<{ weight?: "duotone" }>;
    label?: React.ReactNode;
  }
>;

const ChartContext = React.createContext<ChartConfig | null>(null);

function useChart() {
  const config = React.use(ChartContext);

  if (!config) {
    throw new Error("useChart must be used within a <ChartContainer />");
  }

  return config;
}

const CHART_THEME = {
  "--ts-chart-1": "var(--chart-1)",
  "--ts-chart-2": "var(--chart-2)",
  "--ts-chart-3": "var(--chart-3)",
  "--ts-chart-4": "var(--chart-4)",
  "--ts-chart-5": "var(--chart-5)",
  "--ts-chart-6": "var(--muted-foreground)",
  "--ts-chart-focus-fill": "var(--card)",
  "--ts-chart-crosshair-marker-fill": "var(--card)",
  "--ts-chart-tooltip-background": "var(--popover)",
  "--ts-chart-tooltip-color": "var(--popover-foreground)",
  "--ts-chart-tooltip-border": "1px solid var(--border)",
  "--ts-chart-tooltip-border-radius": "var(--radius-lg)",
  "--ts-chart-tooltip-shadow": "var(--shadow-lg)",
  "--ts-chart-tooltip-padding": "0.625rem 0.75rem",
  "--ts-chart-tooltip-font": "inherit",
  "--ts-chart-tooltip-active-row-background": "transparent",
  "--ts-chart-tooltip-active-row-shadow": "none",
} as React.CSSProperties;

/**
 * Wraps a `@tanstack/charts` chart: it applies the VitNode chart theme, defines
 * a `--color-<key>` variable per {@link ChartConfig} entry that has a color,
 * and provides the
 * config to the tooltip and legend.
 */
function ChartContainer({
  id,
  className,
  children,
  config,
  style,
  ...props
}: React.ComponentProps<"div"> & {
  config: ChartConfig;
}) {
  const uniqueId = React.useId();
  const chartId = `chart-${id ?? uniqueId.replace(/:/g, "")}`;

  return (
    <ChartContext.Provider value={config}>
      <div
        className={cn(
          "text-muted-foreground [&_.ts-chart:focus-visible]:outline-ring flex w-full min-w-0 flex-col gap-4 text-xs tabular-nums [&_.ts-chart]:rounded-sm [&_.ts-chart]:outline-hidden [&_.ts-chart:focus-visible]:outline-2 [&_[data-ts-key=grid]]:[stroke-dasharray:3_3] [&_[data-ts-key=grid]]:[stroke-opacity:0.18]",
          className,
        )}
        data-chart={chartId}
        data-slot="chart"
        style={{ ...CHART_THEME, ...style }}
        {...props}
      >
        <ChartStyle config={config} id={chartId} />
        {children}
      </div>
    </ChartContext.Provider>
  );
}

const ChartStyle = ({ id, config }: { config: ChartConfig; id: string }) => {
  const colorConfig = Object.entries(config).filter(
    ([, config]) => config.theme ?? config.color,
  );

  if (!colorConfig.length) {
    return null;
  }

  return (
    <style
      // oxlint-disable-next-line react/no-danger
      dangerouslySetInnerHTML={{
        __html: Object.entries(THEMES)
          .map(
            ([theme, prefix]) => `
${prefix} [data-chart=${id}] {
${colorConfig
  .map(([key, itemConfig]) => {
    const color =
      itemConfig.theme?.[theme as keyof typeof itemConfig.theme] ??
      itemConfig.color;

    return color ? `  --color-${key}: ${color};` : null;
  })
  .join("\n")}
}
`,
          )
          .join("\n"),
      }}
    />
  );
};

const readField = (datum: unknown, key: string): unknown =>
  typeof datum === "object" && datum !== null && key in datum
    ? (datum as Record<string, unknown>)[key]
    : undefined;

const configKey = (datum: unknown, key: string) => {
  const value = readField(datum, key);

  return typeof value === "string" ? value : key;
};

const formatValue = (value: unknown, locale: string) => {
  if (typeof value === "number") return value.toLocaleString(locale);
  // The tooltip opens on pointer or focus, so it never renders on the server.
  // react-doctor-disable-next-line react-doctor/no-locale-format-in-render
  if (value instanceof Date) return value.toLocaleDateString(locale);

  return typeof value === "string" ? value : "";
};

/**
 * Tooltip body for a chart inside {@link ChartContainer}. Labels come from the
 * config and values are formatted in the UI language. `indicator` is `"dot"`
 * (default), `"line"` or `"dashed"`; `hideLabel` and `hideIndicator` default to
 * `false`.
 */
function ChartTooltipContent({
  points,
  className,
  indicator = "dot",
  hideLabel = false,
  hideIndicator = false,
  labelFormatter,
  labelClassName,
  formatter,
  color,
  nameKey,
  labelKey,
  valueKey,
}: Pick<ChartTooltipBodyContext, "points"> & {
  className?: string;
  color?: string;
  formatter?: (
    value: unknown,
    name: React.ReactNode,
    point: ChartPoint,
    index: number,
  ) => React.ReactNode;
  hideIndicator?: boolean;
  hideLabel?: boolean;
  indicator?: "dashed" | "dot" | "line";
  labelClassName?: string;
  labelFormatter?: (
    label: React.ReactNode,
    points: readonly ChartPoint[],
  ) => React.ReactNode;
  labelKey?: string;
  nameKey?: string;
  valueKey?: string;
}) {
  const config = useChart();
  const locale = useLocale();

  if (!points.length) {
    return null;
  }

  const tooltipLabel = (() => {
    if (hideLabel) {
      return null;
    }

    const [point] = points;
    const raw = labelKey ? readField(point?.datum, labelKey) : point?.xValue;
    const value =
      (typeof raw === "string" ? config[raw]?.label : undefined) ??
      formatValue(raw, locale);

    if (labelFormatter) {
      return (
        <div className={cn("font-medium", labelClassName)}>
          {labelFormatter(value, points)}
        </div>
      );
    }

    if (!value) {
      return null;
    }

    return <div className={cn("font-medium", labelClassName)}>{value}</div>;
  })();

  const nestLabel = points.length === 1 && indicator !== "dot";

  return (
    <div
      className={cn(
        "bg-popover text-popover-foreground ring-border grid min-w-36 items-start gap-2 rounded-lg px-3 py-2.5 text-xs leading-snug shadow-lg ring-1",
        className,
      )}
    >
      {!nestLabel ? tooltipLabel : null}
      <div className="grid gap-1.5">
        {points.map((point, index) => {
          const key = nameKey
            ? configKey(point.datum, nameKey)
            : point.group === null
              ? undefined
              : point.groupLabel;
          const itemConfig = key ? config[key] : undefined;
          const name = itemConfig?.label ?? key;
          const value = valueKey
            ? readField(point.datum, valueKey)
            : point.yValue;
          const indicatorColor = color ?? point.color;

          return (
            <div
              className={cn(
                "[&>svg]:text-muted-foreground flex w-full flex-wrap items-stretch gap-2 [&>svg]:size-2.5",
                indicator === "dot" && "items-center",
              )}
              key={point.key}
            >
              {formatter ? (
                formatter(value, name, point, index)
              ) : (
                <>
                  {itemConfig?.icon ? (
                    <itemConfig.icon aria-hidden weight="duotone" />
                  ) : (
                    !hideIndicator && (
                      <div
                        className={cn(
                          "shrink-0 rounded-xs border-(--color-border) bg-(--color-bg)",
                          {
                            "size-2 rounded-full": indicator === "dot",
                            "w-1": indicator === "line",
                            "w-0 border-[1.5px] border-dashed bg-transparent":
                              indicator === "dashed",
                            "my-0.5": nestLabel && indicator === "dashed",
                          },
                        )}
                        style={
                          {
                            "--color-bg": indicatorColor,
                            "--color-border": indicatorColor,
                          } as React.CSSProperties
                        }
                      />
                    )
                  )}
                  <div
                    className={cn(
                      "flex flex-1 justify-between gap-4 leading-none",
                      nestLabel ? "items-end" : "items-center",
                    )}
                  >
                    <div className="grid gap-1.5">
                      {nestLabel ? tooltipLabel : null}
                      {name ? (
                        <span className="text-muted-foreground">{name}</span>
                      ) : null}
                    </div>
                    {value != null && (
                      <span className="text-popover-foreground font-medium tabular-nums">
                        {formatValue(value, locale)}
                      </span>
                    )}
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * A legend for the series in the surrounding {@link ChartContainer}'s config
 * that have a color, or only `keys` when given. Renders nothing when there are no series;
 * `hideIcon` defaults to `false`.
 */
function ChartLegend({
  className,
  hideIcon = false,
  keys,
  ...props
}: React.ComponentProps<"ul"> & {
  hideIcon?: boolean;
  keys?: readonly string[];
}) {
  const config = useChart();
  const items = keys ?? chartColorKeys(config);

  if (!items.length) {
    return null;
  }

  return (
    <ul
      className={cn(
        "flex flex-wrap items-center justify-center gap-x-4 gap-y-2 font-medium",
        className,
      )}
      data-slot="chart-legend"
      {...props}
    >
      {items.map(key => {
        const itemConfig = config[key];

        return (
          <li
            className="[&>svg]:text-muted-foreground flex items-center gap-1.5 [&>svg]:size-3"
            key={key}
          >
            {itemConfig?.icon && !hideIcon ? (
              <itemConfig.icon aria-hidden weight="duotone" />
            ) : (
              <span
                aria-hidden
                className="size-2 shrink-0 rounded-full"
                style={{ backgroundColor: `var(--color-${key})` }}
              />
            )}
            {itemConfig?.label ?? key}
          </li>
        );
      })}
    </ul>
  );
}

export { ChartContainer, ChartLegend, ChartStyle, ChartTooltipContent };
