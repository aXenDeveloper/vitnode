import { CaretRightIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import React from "react";
import { useTranslations } from "use-intl";

import type { DataTableRowId } from "./data-table-content";

import { MotionFeatures } from "../motion-features";
import { Button } from "../ui/button";
import { TableCell, TableRow } from "../ui/table";

/**
 * Expandable rows: each row gets a toggle that opens a full-width panel below
 * it. Rows that leave the page are collapsed.
 */
export interface ExpandableDataTable<T> {
  /** Whether a row gets a toggle. Defaults to every row. */
  canExpand?: (row: T) => boolean;
  /** Row ids open on first render. */
  defaultExpanded?: DataTableRowId[];
  /** The panel's content, rendered only while the row is open. */
  render: (row: T) => React.ReactNode;
}

/** Which rows are open. Ids no longer on the page are dropped when it changes. */
export const useRowExpansionDataTable = ({
  defaultExpanded,
  rowIds,
}: {
  defaultExpanded?: DataTableRowId[];
  rowIds: DataTableRowId[];
}) => {
  const [expanded, setExpanded] = React.useState<DataTableRowId[]>(
    defaultExpanded ?? [],
  );
  const pageKey = rowIds.join(",");
  const [prevPageKey, setPrevPageKey] = React.useState(pageKey);

  if (pageKey !== prevPageKey) {
    setPrevPageKey(pageKey);
    const visibleIds = new Set(rowIds);
    setExpanded(current => {
      const next = current.filter(id => visibleIds.has(id));

      return next.length === current.length ? current : next;
    });
  }

  const isExpanded = React.useCallback(
    (id: DataTableRowId) => expanded.includes(id),
    [expanded],
  );

  const toggle = React.useCallback((id: DataTableRowId) => {
    setExpanded(current =>
      current.includes(id)
        ? current.filter(item => item !== id)
        : [...current, id],
    );
  }, []);

  return { isExpanded, toggle };
};

/** The toggle column's header: a screen-reader-only label. */
export function ExpandHeaderDataTable() {
  const t = useTranslations("core.global.data_table");

  return <span className="sr-only">{t("row_details")}</span>;
}

/** A row's open/close button, linked to its panel through `aria-controls`. */
export function ExpandToggleDataTable({
  controls,
  expanded,
  onToggle,
}: {
  controls: string;
  expanded: boolean;
  onToggle: () => void;
}) {
  const t = useTranslations("core.global.data_table");

  return (
    <Button
      aria-controls={controls}
      aria-expanded={expanded}
      aria-label={expanded ? t("collapse_row") : t("expand_row")}
      className="-ms-1.5"
      onClick={onToggle}
      size="icon-sm"
      variant="ghost"
    >
      <CaretRightIcon
        aria-hidden="true"
        className={cn(
          "transition-transform duration-200 ease-out motion-reduce:transition-none",
          expanded ? "rotate-90" : "rtl:rotate-180",
        )}
      />
    </Button>
  );
}

/** The full-width row holding an open panel; `id` is what the toggle controls. */
export function ExpandedRowDataTable({
  children,
  colSpan,
  id,
}: {
  children: React.ReactNode;
  colSpan: number;
  id: string;
}) {
  const shouldReduceMotion = useReducedMotion();
  const collapsed = shouldReduceMotion
    ? { opacity: 0 }
    : { height: 0, opacity: 0 };

  return (
    <TableRow className="bg-muted/30 hover:bg-muted/30">
      <TableCell className="p-0! whitespace-normal" colSpan={colSpan}>
        <MotionFeatures>
          <m.div
            // Pushes the rows below down as it opens; a transform would overlap
            // them. One row at a time, so the layout is cheap.
            // react-doctor-disable-next-line react-doctor/no-layout-property-animation
            animate={{ height: "auto", opacity: 1 }}
            className="sticky start-0 w-[100cqi] overflow-hidden"
            data-testid="table-expanded-row"
            exit={collapsed}
            id={id}
            initial={collapsed}
            transition={{
              height: { type: "spring", duration: 0.3, bounce: 0 },
              opacity: { duration: 0.2, ease: "easeOut" },
            }}
          >
            <div className="px-4 py-4 sm:px-6">{children}</div>
          </m.div>
        </MotionFeatures>
      </TableCell>
    </TableRow>
  );
}
