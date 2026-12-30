import { cn } from "cn";

import type { AlignDataTable } from "./data-table-content";

/**
 * Text alignment, never `flex`: a flex cell leaves the table row, and two
 * adjacent ones would share one anonymous cell, one above the other.
 */
export const alignClassName = (align?: AlignDataTable) =>
  cn({
    "text-center": align === "center",
    "text-right": align === "right",
  });
