import type { AdminDashboardWidgetRows } from "../widgets/types";
import type { Columns } from "./geometry";

// A full 12-track board when space allows. Fold the narrowest cards to
// thirds or halves as the containing panel shrinks, without changing storage.
export const spanClasses: Record<Columns, string> = {
  3: "@2xl/board:col-span-6 @5xl/board:col-span-3",
  4: "@2xl/board:col-span-4",
  6: "@2xl/board:col-span-6",
  8: "@2xl/board:col-span-8",
  9: "@2xl/board:col-span-6 @5xl/board:col-span-9",
  12: "col-span-full",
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
export const gridClasses =
  "grid grid-cols-1 items-stretch gap-4 @2xl/board:grid-cols-12";
