import type React from "react";

import { cn } from "cn";
import { useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import { useState } from "react";

import type { DataTableRowId } from "./data-table-content";

import { TableRow } from "../ui/table";

const MotionTableRow = m.create(TableRow);

const EASE_OUT = [0.22, 1, 0.36, 1] as const;

export interface RowMotionDataTable {
  entering: boolean;
}

export const enteringRowIdsDataTable = (
  previous: readonly DataTableRowId[],
  next: readonly DataTableRowId[],
): ReadonlySet<DataTableRowId> => {
  const before = new Set(previous);

  return new Set(next.filter(id => !before.has(id)));
};

export const useEnteringRowIdsDataTable = (
  rowIds: readonly DataTableRowId[],
): ReadonlySet<DataTableRowId> => {
  const [previousRowIds, setPreviousRowIds] = useState(rowIds);
  const [entering, setEntering] = useState<ReadonlySet<DataTableRowId>>(
    () => new Set(),
  );

  if (previousRowIds !== rowIds) {
    setPreviousRowIds(rowIds);
    setEntering(enteringRowIdsDataTable(previousRowIds, rowIds));
  }

  return entering;
};

export const AnimatedTableRow = ({
  className,
  motion,
  ...props
}: Omit<
  React.ComponentProps<typeof TableRow>,
  | "onAnimationEnd"
  | "onAnimationIteration"
  | "onAnimationStart"
  | "onDrag"
  | "onDragEnd"
  | "onDragStart"
> & {
  motion?: RowMotionDataTable;
}) => {
  const shouldReduceMotion = useReducedMotion();

  const rowClassName = cn(
    "bg-card hover:bg-[color-mix(in_oklab,var(--muted)_60%,var(--card))] has-aria-expanded:bg-[color-mix(in_oklab,var(--muted)_60%,var(--card))]",
    "data-[state=selected]:bg-[color-mix(in_oklab,var(--primary)_6%,var(--card))] data-[state=selected]:hover:bg-[color-mix(in_oklab,var(--primary)_10%,var(--card))]",
    className,
  );

  if (!motion) {
    return <TableRow className={rowClassName} {...props} />;
  }

  return (
    <MotionTableRow
      {...props}
      animate={{ opacity: 1 }}
      className={rowClassName}
      initial={motion.entering ? { opacity: 0 } : false}
      layout={shouldReduceMotion ? false : "position"}
      transition={{
        layout: { duration: 0.24, ease: [0.4, 0, 0.2, 1] },
        opacity: { duration: 0.15, ease: EASE_OUT },
      }}
    />
  );
};
