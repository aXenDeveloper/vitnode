import { cn } from "cn";
import React from "react";

import type { EmptyIllustration } from "../ui/empty";
import type { ExpandableDataTable } from "./expansion";
import type { FilterDataTable } from "./filters";
import type { GroupByDataTable } from "./group";
import type { PaginationDataTable } from "./pagination";
import type { ReorderableDataTable } from "./row-order";
import type { SearchDataTable } from "./search";

import { Skeleton } from "../ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../ui/table";

/** Shared surface for the loaded table and its skeleton. */
export const tableSurfaceClassName =
  "bg-muted text-foreground min-w-0 rounded-xl p-1.5";

/** Keep the scrollport and its pinned cells on an opaque inner panel. */
export const tablePanelClassName =
  "bg-card text-card-foreground ring-border grid grid-cols-[minmax(0,1fr)] overflow-hidden rounded-lg shadow-xs ring-1";

/** Align outer columns with the toolbar and footer in both states. */
export const tableColumnsClassName = cn(
  "border-separate border-spacing-0",
  "[&>*>tr>:is(td,th):first-child]:ps-4 [&>*>tr>:is(td,th):last-child]:pe-4",
  "[&>*>tr>:is(td,th)]:border-b [&>*>tr>:is(td,th):not(:first-child)]:border-s [&>tbody:last-child>tr:last-child>td]:border-b-0",
  "[&>tbody>tr>td:not([colspan])]:h-11 [&>thead>tr>th]:h-11",
);

export type DataTableRowId = number | string;

export interface DataTableTMin {
  id: DataTableRowId;
}

export interface SearchParamsDataTable<T = unknown> {
  cursor?: string;
  first?: string;
  last?: string;
  order?: "asc" | "desc";
  orderBy?: keyof T;
}

export type AlignDataTable = "center" | "left" | "right";

interface ColumnDefBase<T extends DataTableTMin> {
  align?: AlignDataTable;
  /** Renders the cell. Defaults to the `accessorKey` value. */
  cell?: (data: { allData: T[]; row: T }) => React.ReactNode;
  className?: string;
  header: React.ReactNode;
}

interface AccessorColumnDef<T extends DataTableTMin> extends ColumnDefBase<T> {
  /** The row key the column shows, and sorts by when listed in `order.columns`. */
  accessorKey: keyof T;
  id?: string;
}

interface DisplayColumnDef<T extends DataTableTMin> extends ColumnDefBase<T> {
  accessorKey?: never;
  /**
   * `"actions"` pins the column to the end edge, so row actions stay visible
   * while a wide table scrolls sideways.
   */
  id: string;
}

/** One column of a `ContentDataTable`: bound to a row key, or a display column with its own `id`. */
export type ColumnDef<T extends DataTableTMin> =
  | AccessorColumnDef<T>
  | DisplayColumnDef<T>;

/** What `ContentDataTable` accepts. */
export type DataTableProps<T extends DataTableTMin> = Omit<
  React.ComponentProps<typeof Table>,
  "columns"
> &
  Partial<React.ComponentProps<typeof PaginationDataTable>> &
  React.ComponentProps<typeof SearchDataTable> & {
    /** Adds a checkbox per row and shows these actions while rows are selected. */
    bulkActions?: React.ReactNode;
    /** Show selection actions in place of pagination on short tables. Defaults to a floating bar. */
    bulkActionsPlacement?: "floating" | "footer";
    columns?: ColumnDef<T>[];
    /** Replaces the default empty state. */
    customNoResults?: {
      description?: string;
      footer?: React.ReactNode;
      icon?: React.ReactNode;
      /** Illustration for the missing rows. Defaults to search. */
      illustration?: EmptyIllustration;
      title?: string;
    };
    /** The rows of the current page. */
    edges: T[];
    expandable?: ExpandableDataTable<T>;
    /** Faceted filters in the toolbar, kept in the URL. */
    filters?: FilterDataTable[];
    /**
     * How `filters` are shown. `"inline"` (default): a dropdown per filter next
     * to the search. `"panel"`: one "Filters" button that opens an inline
     * panel with a select per filter, applied together with "Show results".
     * "builder" lets users add and remove searchable filter groups before applying.
     */
    filtersLayout?: "builder" | "inline" | "panel";
    groupBy?: GroupByDataTable<T>;
    /** A band above the table, e.g. a count or an action button. */
    header?: React.ReactNode;
    id: string;
    order: {
      /** The columns a header click sorts by. */
      columns?: (keyof T)[];
      /** The sort used while the URL names none. */
      defaultOrder: {
        column: keyof T;
        order: "asc" | "desc";
      };
    };
    /** Renders each row as one full-width cell instead of `columns`. */
    renderRow?: (data: { allData: T[]; row: T }) => React.ReactNode;
    /** Lets rows be dragged into a new order. */
    reorderable?: ReorderableDataTable<T>;
    /**
     * Makes a whole row clickable (and Enter/Space-activatable); clicks on
     * controls inside it are ignored. Ignored when `bulkActions` is set.
     */
    rowOpens?: (row: T) => void;
    /** Shows a search box in the toolbar, kept in the URL. */
    search?: boolean;
  };

const SKELETON_HEAD_WIDTHS = ["w-24", "w-16", "w-20", "w-14"];
const SKELETON_CELL_WIDTHS = ["w-full", "w-3/4", "w-1/2", "w-5/6", "w-2/3"];

/** A loading placeholder shaped like a `ContentDataTable`, for `Suspense` fallbacks. */
export const DataTableSkeleton = ({
  columns,
  header = false,
  rows = 6,
  toolbar = false,
}: {
  columns: number;
  header?: boolean;
  rows?: number;
  toolbar?: boolean;
}) => {
  const headerIds = Array.from({ length: columns }, (_, i) => `s-head-${i}`);
  const rowIds = Array.from({ length: rows }, (_, i) => `s-row-${i}`);

  return (
    // The surface the table settles into, band for band — see `ContentDataTable`.
    <div className={tableSurfaceClassName}>
      {header && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-8 w-40" />
        </div>
      )}

      {toolbar && (
        <div className="flex flex-wrap items-center gap-2 px-4 pt-1 pb-3">
          <Skeleton className="h-10 min-w-0 flex-1" />
          <Skeleton className="h-10 w-24" />
        </div>
      )}

      <div className={tablePanelClassName}>
        <Table className={tableColumnsClassName}>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {headerIds.map((hid, i) => (
                <TableHead key={hid}>
                  <Skeleton
                    className={cn(
                      "h-4",
                      SKELETON_HEAD_WIDTHS[i % SKELETON_HEAD_WIDTHS.length],
                    )}
                  />
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rowIds.map((rid, i) => (
              <TableRow key={rid}>
                {headerIds.map((hid, j) => (
                  <TableCell key={`${rid}-${hid}`}>
                    <Skeleton
                      className={cn(
                        "h-5",
                        SKELETON_CELL_WIDTHS[
                          (i + j) % SKELETON_CELL_WIDTHS.length
                        ],
                      )}
                    />
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="@container">
        <div className="flex w-full flex-col gap-4 px-4 pt-3 pb-1.5 @2xl:flex-row @2xl:items-center @2xl:justify-between">
          <div className="flex h-5 items-center">
            <Skeleton className="h-4 w-40" />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 @2xl:justify-end @2xl:gap-6">
            <Skeleton className="h-8 w-18" />

            <div className="flex items-center gap-1">
              <Skeleton className="size-8 sm:w-24" />
              <Skeleton className="size-8 sm:w-20" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
