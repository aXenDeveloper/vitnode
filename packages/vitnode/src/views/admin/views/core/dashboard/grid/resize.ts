import type {
  AdminDashboardWidgetRows,
  AdminDashboardWidgetSpan,
} from "../widgets/types";
import type { Columns } from "./geometry";

import { minimum, widths } from "./geometry";

export const WIDGET_ROWS = [
  1, 2, 3,
] as const satisfies readonly AdminDashboardWidgetRows[];

export interface WidgetSize {
  columns: Columns;
  rows: AdminDashboardWidgetRows;
}

export interface GridMetrics {
  columns: number;
  gap: number;
  rowHeights: Readonly<Record<AdminDashboardWidgetRows, number>>;
  track: number;
}

const columnsWidth = (columns: number, { gap, track }: GridMetrics): number =>
  columns * track + (columns - 1) * gap;

const closest = <T extends number>(
  options: readonly T[],
  distance: (option: T) => number,
): T =>
  options.reduce((best, option) =>
    distance(option) < distance(best) ? option : best,
  );

export const resizeTarget = ({
  dx,
  dy,
  maxColumns = 12,
  metrics,
  minSpan,
  start,
}: {
  dx: number;
  dy: number;
  maxColumns?: number;
  metrics: GridMetrics;
  minSpan: AdminDashboardWidgetSpan;
  start: WidgetSize;
}): WidgetSize => {
  const options = widths.filter(
    columns => columns >= minimum(minSpan) && columns <= maxColumns,
  );
  const width = columnsWidth(start.columns, metrics) + dx;
  const height = metrics.rowHeights[start.rows] + dy;

  return {
    columns:
      metrics.columns === 1 || dx === 0 || options.length === 0
        ? start.columns
        : closest(options, columns =>
            Math.abs(columnsWidth(columns, metrics) - width),
          ),
    rows: closest(WIDGET_ROWS, rows =>
      Math.abs(metrics.rowHeights[rows] - height),
    ),
  };
};

const clampRows = (rows: number): AdminDashboardWidgetRows =>
  Math.min(WIDGET_ROWS.length, Math.max(1, rows)) as AdminDashboardWidgetRows;

export const stepSize = ({
  key,
  minSpan,
  rtl,
  size,
}: {
  key: string;
  minSpan: AdminDashboardWidgetSpan;
  rtl: boolean;
  size: WidgetSize;
}): null | WidgetSize => {
  const wider = rtl ? "ArrowLeft" : "ArrowRight";
  const narrower = rtl ? "ArrowRight" : "ArrowLeft";

  switch (key) {
    case "ArrowDown":
      return { ...size, rows: clampRows(size.rows + 1) };
    case "ArrowUp":
      return { ...size, rows: clampRows(size.rows - 1) };
    case narrower:
    case wider: {
      const options = widths.filter(columns => columns >= minimum(minSpan));
      const next = options.indexOf(size.columns) + (key === wider ? 1 : -1);

      return { ...size, columns: options[next] ?? size.columns };
    }
    default:
      return null;
  }
};
