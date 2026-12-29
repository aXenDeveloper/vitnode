import { cn } from "cn";

import type {
  ColumnDef,
  DataTableProps,
  DataTableTMin,
} from "./data-table-content";

import { TableHead, TableHeader, TableRow } from "../ui/table";
import { alignClassName } from "./align";
import { OrderTableHeadDataTable } from "./order-table-head";
import { isPinnedColumn, pinnedHeadClassName } from "./pinned";
import { readTableOrder } from "./url-state";

type SortStateDataTable = "ascending" | "descending" | "none";

export const HeadRowDataTable = <T extends DataTableTMin>({
  columns,
  order,
  searchParams,
}: {
  columns: ColumnDef<T>[];
  order: DataTableProps<T>["order"];
  searchParams: URLSearchParams;
}) => {
  // Announced as well as drawn: a screen reader does not read out the arrow.
  const ordered = readTableOrder(searchParams, {
    column: String(order.defaultOrder.column),
    order: order.defaultOrder.order,
  });
  const orderableColumns = new Set(order.columns);
  const isOrderable = (column: ColumnDef<T>) =>
    column.accessorKey != null && orderableColumns.has(column.accessorKey);
  const sortStateOf = (
    column: ColumnDef<T>,
  ): SortStateDataTable | undefined => {
    if (!isOrderable(column)) {
      return undefined;
    }
    if (ordered.column !== String(column.accessorKey)) {
      return "none";
    }

    return ordered.order === "asc" ? "ascending" : "descending";
  };

  return (
    <TableHeader>
      <TableRow className="hover:bg-transparent">
        {columns.map(column => (
          <TableHead
            aria-sort={sortStateOf(column)}
            className={cn(
              alignClassName(column.align),
              isPinnedColumn(column) && pinnedHeadClassName,
              column.className,
            )}
            data-pinned={isPinnedColumn(column) ? "end" : undefined}
            key={column.id ?? String(column.accessorKey)}
            scope="col"
          >
            {isOrderable(column) && column.accessorKey != null ? (
              <OrderTableHeadDataTable
                align={column.align}
                id={column.accessorKey}
                order={order}
              >
                {column.header}
              </OrderTableHeadDataTable>
            ) : (
              column.header
            )}
          </TableHead>
        ))}
      </TableRow>
    </TableHeader>
  );
};
