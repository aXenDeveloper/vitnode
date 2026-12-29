import { cn } from "cn";

import type { ColumnDef, DataTableTMin } from "./data-table-content";

export const isPinnedColumn = <T extends DataTableTMin>(column: ColumnDef<T>) =>
  column.id === "actions";

const PINNED_EDGE_CLASS_NAME = cn(
  "sticky end-0 z-10",
  "before:pointer-events-none before:absolute before:end-full before:top-0 before:bottom-px before:w-(--scroll-fade-e) before:[background:inherit]",
  "before:[mask-image:linear-gradient(to_left,#000,transparent)] rtl:before:[mask-image:linear-gradient(to_right,#000,transparent)]",
  "before:[--_scroll-fade-size-e:calc(var(--spacing)*10)]",
  "supports-[animation-timeline:scroll()]:before:[animation-duration:1ms] supports-[animation-timeline:scroll()]:before:[animation-name:scroll-fade-reveal-e]",
  "supports-[animation-timeline:scroll()]:before:[animation-fill-mode:both] supports-[animation-timeline:scroll()]:before:[animation-timeline:scroll(nearest_inline)]",
  "supports-[animation-timeline:scroll()]:before:[animation-range:calc(100%_-_var(--scroll-fade-reveal,calc(var(--spacing)*24)))_100%]",
);

export const pinnedHeadClassName = cn(PINNED_EDGE_CLASS_NAME, "bg-card");

// The row paints an opaque tint, so the pinned cell follows it through every
// selection and hover frame, even when other columns scroll underneath.
export const pinnedCellClassName = cn(PINNED_EDGE_CLASS_NAME, "bg-inherit");
