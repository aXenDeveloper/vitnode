import type React from "react";

import { MagnifyingGlassMinusIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { AnimatePresence } from "motion/react";

import type {
  ColumnDef,
  DataTableProps,
  DataTableTMin,
} from "./data-table-content";
import type { ExpandableDataTable } from "./expansion";

import { Empty, EmptyContent, EmptyHeader, EmptyMedia } from "../ui/empty";
import { TableBody, TableCell, TableRow } from "../ui/table";
import { alignClassName } from "./align";
import { ExpandedRowDataTable } from "./expansion";
import { NoResultsDataTable } from "./no-results";
import { isPinnedColumn, pinnedCellClassName } from "./pinned";
import { AnimatedTableRow, type RowMotionDataTable } from "./row-motion";
import { RowSelectableDataTable } from "./selection";

const INTERACTIVE_TARGET =
  "a,button,input,label,select,summary,textarea,[contenteditable=true],[role=button],[role=checkbox],[role=combobox],[role=link],[role=menuitem],[role=radio],[role=switch]";

const isInsideControl = (target: EventTarget) =>
  Boolean((target as HTMLElement).closest(INTERACTIVE_TARGET));

const cellContentOf = <T extends DataTableTMin>(
  column: ColumnDef<T>,
  row: T,
  rows: T[],
): React.ReactNode => {
  if (column.cell) {
    return column.cell({ allData: rows, row });
  }
  if (column.accessorKey != null) {
    const value = row[column.accessorKey];

    return value == null ? (
      <span className="text-muted-foreground">—</span>
    ) : (
      String(value)
    );
  }

  return "";
};

const OpenableRowDataTable = <T extends DataTableTMin>({
  children,
  motion,
  row,
  rowOpens,
}: {
  children: React.ReactNode;
  motion?: RowMotionDataTable;
  row: T;
  rowOpens?: (row: T) => void;
}) => {
  if (!rowOpens) {
    return <AnimatedTableRow motion={motion}>{children}</AnimatedTableRow>;
  }

  return (
    <AnimatedTableRow
      className="focus-visible:bg-muted/60 focus-visible:outline-ring active:not-has-[:is(a,button,input,label,select,textarea):active]:bg-muted cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2"
      motion={motion}
      onClick={event => {
        // Selecting text in a cell is reading it, not asking to leave.
        if (
          event.defaultPrevented ||
          !event.currentTarget.contains(event.target as Node) ||
          isInsideControl(event.target) ||
          window.getSelection()?.toString()
        ) {
          return;
        }
        rowOpens(row);
      }}
      onKeyDown={event => {
        if (event.defaultPrevented || event.target !== event.currentTarget) {
          return;
        }
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          rowOpens(row);
        }
      }}
      tabIndex={0}
    >
      {children}
    </AnimatedTableRow>
  );
};

export const RowDataTable = <T extends DataTableTMin>({
  columns,
  expandable,
  expanded,
  expandedId,
  motion,
  row,
  rowOpens,
  rows,
  selectable,
}: {
  columns: ColumnDef<T>[];
  expandable?: ExpandableDataTable<T>;
  expanded: boolean;
  expandedId: string;
  motion?: RowMotionDataTable;
  row: T;
  rowOpens?: (row: T) => void;
  rows: T[];
  selectable: boolean;
}) => {
  const cells = columns.map(column => (
    <TableCell
      className={cn(
        !column.cell && "max-w-prose wrap-anywhere whitespace-normal",
        alignClassName(column.align),
        isPinnedColumn(column) && pinnedCellClassName,
        column.className,
      )}
      data-pinned={isPinnedColumn(column) ? "end" : undefined}
      key={`${row.id}_${column.id ?? String(column.accessorKey)}`}
    >
      {cellContentOf(column, row, rows)}
    </TableCell>
  ));

  return (
    <>
      {selectable ? (
        <RowSelectableDataTable id={row.id} motion={motion}>
          {cells}
        </RowSelectableDataTable>
      ) : (
        <OpenableRowDataTable motion={motion} row={row} rowOpens={rowOpens}>
          {cells}
        </OpenableRowDataTable>
      )}
      {expandable && (
        <AnimatePresence initial={false}>
          {expanded && (
            <ExpandedRowDataTable
              colSpan={columns.length}
              id={expandedId}
              key="expanded"
            >
              {expandable.render(row)}
            </ExpandedRowDataTable>
          )}
        </AnimatePresence>
      )}
    </>
  );
};

export const EmptyBodyDataTable = ({
  colSpan,
  customNoResults,
}: {
  colSpan: number;
  customNoResults: DataTableProps<DataTableTMin>["customNoResults"];
}) => (
  <TableBody>
    <TableRow className="hover:bg-transparent">
      <TableCell className="!p-0 whitespace-normal" colSpan={colSpan}>
        <Empty
          className="sticky start-0 w-[100cqi]"
          data-testid="table-no-results"
        >
          <EmptyHeader>
            <EmptyMedia variant="icon">
              {customNoResults?.icon ?? (
                <MagnifyingGlassMinusIcon aria-hidden weight="duotone" />
              )}
            </EmptyMedia>
            <NoResultsDataTable
              description={customNoResults?.description}
              title={customNoResults?.title}
            />
          </EmptyHeader>
          {!!customNoResults?.footer && (
            <EmptyContent>{customNoResults.footer}</EmptyContent>
          )}
        </Empty>
      </TableCell>
    </TableRow>
  </TableBody>
);
