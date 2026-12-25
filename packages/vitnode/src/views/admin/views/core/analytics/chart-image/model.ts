import type { CohortLevel } from "../cohort-scale";

/** Colors are CSS values, `var(--chart-1)` included; the renderer resolves them. */
export interface ChartImageLegendItem {
  color: string;
  label: string;
  /** `unknown` is the hatching of a cell without a value. */
  style: "dashed" | "solid" | "striped" | "unknown";
}

export interface ChartImageSeries {
  color: string;
  isStriped?: boolean;
  kind: "bar" | "line";
  /** Points drawn as a dot, by index. */
  marked?: boolean[];
  style: "dashed" | "solid";
  values: (null | number)[];
}

export interface ChartImageHeatmapCell {
  /** `null` while the value isn't known: hatched, unlike an empty zero. */
  level: CohortLevel | null;
  text: string;
}

export type ChartImagePlot =
  | {
      columns: string[];
      kind: "heatmap";
      rows: { cells: ChartImageHeatmapCell[]; label: string; size: string }[];
    }
  | {
      formatValue: (value: number) => string;
      kind: "trend";
      labels: string[];
      series: ChartImageSeries[];
    }
  | {
      kind: "bars";
      rows: { color: string; label: string; text: string; value: number }[];
    };

export interface ChartImageContent {
  legend: ChartImageLegendItem[];
  plot: ChartImagePlot;
  /** What is counted, e.g. "Members" or "Share of members". */
  unit: string;
}

export interface ChartImageModel extends ChartImageContent {
  source: string;
  subtitle: string;
  title: string;
}

export const CHART_IMAGE_WIDTH = 1200;
/** Pixels per unit: a 2400 px wide file stays sharp on a slide. */
export const CHART_IMAGE_SCALE = 2;
export const CHART_IMAGE_ROW = { bars: 56, heatmap: 36 } as const;

const TREND_HEIGHT = 440;

/** How tall the drawing area is, so rows never shrink to fit. */
export const chartImagePlotHeight = (plot: ChartImagePlot): number => {
  if (plot.kind === "trend") return TREND_HEIGHT;
  if (plot.kind === "bars") return plot.rows.length * CHART_IMAGE_ROW.bars;

  return (plot.rows.length + 1) * CHART_IMAGE_ROW.heatmap;
};

/** Bars stack on each other, lines each stand from zero. */
export const chartImageMax = (series: ChartImageSeries[]): number => {
  const bars = series.filter(({ kind }) => kind === "bar");
  const length = Math.max(0, ...series.map(({ values }) => values.length));
  const stacks = Array.from({ length }, (_, index) =>
    bars.reduce((sum, { values }) => sum + (values[index] ?? 0), 0),
  );
  const lines = series.flatMap(({ kind, values }) =>
    kind === "line" ? values.map(value => value ?? 0) : [],
  );

  return Math.max(0, ...stacks, ...lines);
};
