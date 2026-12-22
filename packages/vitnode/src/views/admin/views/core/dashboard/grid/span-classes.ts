import type {
  AdminDashboardWidgetRows,
  AdminDashboardWidgetSpan,
} from "../widgets/types";

export const spanClasses: Record<AdminDashboardWidgetSpan, string> = {
  1: "@2xl/board:col-span-1",
  2: "@2xl/board:col-span-2",
  3: "@2xl/board:col-span-2 @4xl/board:col-span-3",
};

export const rowsClasses: Record<AdminDashboardWidgetRows, string> = {
  1: "min-h-56",
  2: "min-h-80",
  3: "min-h-112",
};

export const rowsHeightRem: Record<AdminDashboardWidgetRows, number> = {
  1: 14,
  2: 20,
  3: 28,
};

/**
 * The board's tracks follow the room the board itself has, not the window: the
 * sidebar and the open edit panel both take from it. The `board` container is
 * the wrapper in `DashboardGrid`.
 */
export const gridClasses =
  "grid grid-cols-1 items-stretch gap-4 @2xl/board:grid-cols-2 @4xl/board:grid-cols-3";
