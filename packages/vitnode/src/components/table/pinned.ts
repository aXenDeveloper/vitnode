import { cn } from "cn";

import type { ColumnDef, DataTableTMin } from "./data-table-content";

export type PinnedEdgeDataTable = "end" | "start";

// Checkbox, drag handle, disclosure and a custom row's single cell say nothing
// about which row they are on, so none of them is held at the start edge.
const CONTROL_COLUMN_IDS = new Set(["expand", "reorder", "row", "select"]);

/**
 * Which edge a column sticks to while a wide table scrolls sideways: row
 * actions to the end, and on a narrow screen the first column (the row's name)
 * to the start, so a row stays identifiable once its other cells scroll away.
 */
export const pinnedEdgeOf = <T extends DataTableTMin>(
  columns: ColumnDef<T>[],
  index: number,
): PinnedEdgeDataTable | undefined => {
  const column = columns[index];
  if (column.id === "actions") return "end";
  if (
    index === 0 &&
    columns.length > 2 &&
    (column.id === undefined || !CONTROL_COLUMN_IDS.has(column.id))
  ) {
    return "start";
  }

  return undefined;
};

/** Whether the table holds a column at the start edge on a narrow screen. */
export const hasPinnedStartColumn = <T extends DataTableTMin>(
  columns: ColumnDef<T>[],
) => columns.length > 0 && pinnedEdgeOf(columns, 0) === "start";

const PINNED_EDGE_CLASS_NAME = cn(
  "bg-card sticky end-0 z-10 bg-linear-to-r from-transparent to-transparent transition-colors",
  "before:pointer-events-none before:absolute before:end-full before:top-0 before:bottom-px before:w-(--scroll-fade-e) before:[background:inherit]",
  "before:[mask-image:linear-gradient(to_left,#000,transparent)] rtl:before:[mask-image:linear-gradient(to_right,#000,transparent)]",
  "before:[--_scroll-fade-size-e:calc(var(--spacing)*10)]",
  "supports-[animation-timeline:scroll()]:before:[animation-duration:1ms] supports-[animation-timeline:scroll()]:before:[animation-name:scroll-fade-reveal-e]",
  "supports-[animation-timeline:scroll()]:before:[animation-fill-mode:both] supports-[animation-timeline:scroll()]:before:[animation-timeline:scroll(nearest_inline)]",
  "supports-[animation-timeline:scroll()]:before:[animation-range:calc(100%_-_var(--scroll-fade-reveal,calc(var(--spacing)*24)))_100%]",
);

// Narrow screens only: on a wide one the table rarely scrolls, and a sticky
// cell would only repaint what its row already shows. The fade it casts grows
// as the table scrolls away from the start, the mirror of the end edge's.
const PINNED_START_CLASS_NAME = cn(
  "max-md:bg-card max-md:sticky max-md:start-0 max-md:z-10 max-md:bg-linear-to-r max-md:from-transparent max-md:to-transparent max-md:transition-colors",
  "max-md:after:pointer-events-none max-md:after:absolute max-md:after:start-full max-md:after:top-0 max-md:after:bottom-px max-md:after:w-(--scroll-fade-s) max-md:after:[background:inherit]",
  "max-md:after:[mask-image:linear-gradient(to_right,#000,transparent)] max-md:rtl:after:[mask-image:linear-gradient(to_left,#000,transparent)]",
  "max-md:after:[--_scroll-fade-size-s:calc(var(--spacing)*10)]",
  "max-md:supports-[animation-timeline:scroll()]:after:[animation-duration:1ms] max-md:supports-[animation-timeline:scroll()]:after:[animation-name:scroll-fade-reveal-s]",
  "max-md:supports-[animation-timeline:scroll()]:after:[animation-fill-mode:both] max-md:supports-[animation-timeline:scroll()]:after:[animation-timeline:scroll(nearest_inline)]",
  "max-md:supports-[animation-timeline:scroll()]:after:[animation-range:0_var(--scroll-fade-reveal,calc(var(--spacing)*24))]",
);

const PINNED_HEAD_TINT = "from-muted/60 to-muted/60";

// Body cells only: a sticky `td` paints over its row's border and redraws it,
// while a `th`'s border stays visible and would be drawn twice.
const PINNED_CELL_TINT = cn(
  "inset-shadow-[0_-1px_0_var(--color-border)] [tbody>tr:last-child>&]:inset-shadow-none",
  "[tr:hover>&]:from-muted/50 [tr:hover>&]:to-muted/50",
  "[tr:has([aria-expanded=true])>&]:from-muted/50 [tr:has([aria-expanded=true])>&]:to-muted/50",
  "[tr[data-state=selected]>&]:from-primary/15 [tr[data-state=selected]>&]:to-primary/15",
  "[tr[data-state=selected]:hover>&]:from-primary/20 [tr[data-state=selected]:hover>&]:to-primary/20",
);

const PINNED_START_CELL_TINT = cn(
  "max-md:inset-shadow-[0_-1px_0_var(--color-border)] max-md:[tbody>tr:last-child>&]:inset-shadow-none",
  "max-md:[tr:hover>&]:from-muted/50 max-md:[tr:hover>&]:to-muted/50",
  "max-md:[tr:has([aria-expanded=true])>&]:from-muted/50 max-md:[tr:has([aria-expanded=true])>&]:to-muted/50",
  "max-md:[tr[data-state=selected]>&]:from-primary/15 max-md:[tr[data-state=selected]>&]:to-primary/15",
  "max-md:[tr[data-state=selected]:hover>&]:from-primary/20 max-md:[tr[data-state=selected]:hover>&]:to-primary/20",
);

/** Classes for a header cell held at `edge`. */
export const pinnedHeadClassName = (edge: PinnedEdgeDataTable | undefined) => {
  if (edge === "end") return cn(PINNED_EDGE_CLASS_NAME, PINNED_HEAD_TINT);
  if (edge === "start") {
    return cn(
      PINNED_START_CLASS_NAME,
      "max-md:from-muted/60 max-md:to-muted/60",
    );
  }

  return undefined;
};

/** Classes for a body cell held at `edge`. */
export const pinnedCellClassName = (edge: PinnedEdgeDataTable | undefined) => {
  if (edge === "end") return cn(PINNED_EDGE_CLASS_NAME, PINNED_CELL_TINT);
  if (edge === "start")
    return cn(PINNED_START_CLASS_NAME, PINNED_START_CELL_TINT);

  return undefined;
};
