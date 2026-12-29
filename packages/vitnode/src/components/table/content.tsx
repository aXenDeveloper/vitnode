import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { LayoutGroup } from "motion/react";
import React from "react";
import { useTranslations } from "use-intl";

import type {
  ColumnDef,
  DataTableProps,
  DataTableRowId,
  DataTableTMin,
} from "./data-table-content";

import { MotionFeatures } from "../motion-features";
import { Button } from "../ui/button";
import { Table, TableBody } from "../ui/table";
import { TooltipGroup } from "../ui/tooltip";
import { useColumnGlideDataTable } from "./column-motion";
import { HeadRowDataTable } from "./content-head";
import { EmptyBodyDataTable, RowDataTable } from "./content-row";
import {
  tableColumnsClassName,
  tablePanelClassName,
  tableSurfaceClassName,
} from "./data-table-content";
import {
  ExpandHeaderDataTable,
  ExpandToggleDataTable,
  useRowExpansionDataTable,
} from "./expansion";
import {
  filterSelectionOf,
  FiltersDataTable,
  withFilterSelection,
} from "./filters";
import { FiltersPanelDataTable, FiltersPanelToggle } from "./filters-panel";
import { GroupHeadingRowDataTable, groupRowsDataTable } from "./group";
import { useDataTableUrl } from "./navigation";
import { PaginationDataTable } from "./pagination";
import {
  ReorderFallbackBodyDataTable,
  ReorderHandleDataTable,
  ReorderHeaderDataTable,
} from "./reorder-handle";
import { isTableInStoredOrder } from "./reorder-state";
import { useEnteringRowIdsDataTable } from "./row-motion";
import { useRowOrderDataTable } from "./row-order";
import { SearchDataTable } from "./search";
import {
  BulkActionsDataTable,
  BulkActionsFooterDataTable,
  SelectAllDataTable,
  SelectionProviderDataTable,
  SelectRowDataTable,
} from "./selection";
import { withTablePageNumber } from "./url-state";

interface ExpansionColumnDataTable<T extends DataTableTMin> {
  canExpand: (row: T) => boolean;
  expandedIdOf: (row: T) => string;
  isExpanded: (id: DataTableRowId) => boolean;
  toggle: (id: DataTableRowId) => void;
}

const reorderColumn = <T extends DataTableTMin>(): ColumnDef<T> => ({
  id: "reorder",
  header: <ReorderHeaderDataTable />,
  className: "w-8",
  cell: () => <ReorderHandleDataTable />,
});

const selectColumn = <T extends DataTableTMin>(): ColumnDef<T> => ({
  id: "select",
  header: <SelectAllDataTable />,
  className: "w-11 px-3! [&>[role=checkbox]]:mx-auto",
  cell: ({ row }) => <SelectRowDataTable id={row.id} />,
});

const expandColumn = <T extends DataTableTMin>({
  canExpand,
  expandedIdOf,
  isExpanded,
  toggle,
}: ExpansionColumnDataTable<T>): ColumnDef<T> => ({
  id: "expand",
  header: <ExpandHeaderDataTable />,
  className: "w-8",
  cell: ({ row }) =>
    canExpand(row) ? (
      <ExpandToggleDataTable
        controls={expandedIdOf(row)}
        expanded={isExpanded(row.id)}
        onToggle={() => toggle(row.id)}
      />
    ) : null,
});

const customRowColumn = <T extends DataTableTMin>(
  renderRow: NonNullable<DataTableProps<T>["renderRow"]>,
): ColumnDef<T> => ({
  id: "row",
  header: null,
  className: "w-full whitespace-normal",
  cell: renderRow,
});

const withControlColumns = <T extends DataTableTMin>({
  columns,
  expansion,
  reorderable,
  selectable,
}: {
  columns: ColumnDef<T>[];
  expansion?: ExpansionColumnDataTable<T>;
  reorderable: boolean;
  selectable: boolean;
}): ColumnDef<T>[] => [
  ...(reorderable ? [reorderColumn<T>()] : []),
  ...(selectable ? [selectColumn<T>()] : []),
  ...(expansion ? [expandColumn(expansion)] : []),
  ...columns,
];

const ClearTableFilters = ({
  filters,
  onReset,
  search,
}: Pick<DataTableProps<DataTableTMin>, "filters" | "search"> & {
  onReset: () => void;
}) => {
  const t = useTranslations("core.global");
  const { isPending, navigate, searchParams } = useDataTableUrl();
  const next = new URLSearchParams(searchParams);
  if (search) next.delete("search");
  const cleared = (filters ?? []).reduce<string>(
    (query, filter) => withFilterSelection(filter, query, []),
    next.toString(),
  );

  return (
    <Button
      isLoading={isPending}
      onClick={() => {
        onReset();
        navigate(withTablePageNumber(cleared, 1));
      }}
      type="button"
      variant="outline"
    >
      <ArrowCounterClockwiseIcon aria-hidden />
      {t("clear_filters")}
    </Button>
  );
};

const ToolbarDataTable = ({
  filters,
  filtersLayout = "inline",
  search,
  searchPlaceholder,
}: Pick<
  DataTableProps<DataTableTMin>,
  "filters" | "filtersLayout" | "search" | "searchPlaceholder"
>) => {
  const [isPanelOpen, setIsPanelOpen] = React.useState(false);
  const panelId = React.useId();

  if (!search && !filters?.length) {
    return null;
  }

  if (filtersLayout === "panel" && filters?.length) {
    return (
      <div className="px-4 pt-1 pb-3">
        <div className="flex flex-wrap items-center justify-end gap-2">
          {search && (
            <div className="min-w-0 grow basis-44">
              <SearchDataTable searchPlaceholder={searchPlaceholder} />
            </div>
          )}
          <FiltersPanelToggle
            controls={panelId}
            filters={filters}
            isOpen={isPanelOpen}
            onOpenChange={setIsPanelOpen}
          />
        </div>
        <FiltersPanelDataTable
          filters={filters}
          id={panelId}
          isOpen={isPanelOpen}
          onApplied={() => {
            setIsPanelOpen(false);
          }}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2 px-4 pt-1 pb-3">
      {search && (
        <div className="min-w-0 grow basis-48">
          <SearchDataTable searchPlaceholder={searchPlaceholder} />
        </div>
      )}
      {filters && filters.length > 0 && <FiltersDataTable filters={filters} />}
    </div>
  );
};

// dnd-kit is only downloaded by tables that can actually be reordered.
const ReorderableBodyDataTable = React.lazy(async () =>
  import("./reorder").then(module => ({
    default: module.ReorderableBodyDataTable,
  })),
);

/**
 * A server-paginated data table driven by the URL: sorting, cursor paging,
 * search and filters are read from and written to the query string through
 * the enclosing `DataTableNavigationProvider`, so the route's loader fetches
 * each page. Optional row selection with bulk actions, expandable and
 * reorderable rows, and grouping.
 *
 * Pass the API's `edges` and `pageInfo` for the current page. Leave
 * `pageInfo` out for a short list that is never paged, and the pagination
 * footer is not rendered.
 */
export function ContentDataTable<T extends DataTableTMin>({
  bulkActions,
  bulkActionsPlacement = "floating",
  columns = [],
  edges,
  expandable,
  groupBy,
  pageInfo,
  pageSizeOptions,
  order,
  reorderable,
  customNoResults,
  header,
  renderRow: customRow,
  rowOpens,
  search,
  searchPlaceholder,
  filters,
  filtersLayout,
  ...props
}: DataTableProps<T>) {
  const { searchParams } = useDataTableUrl();
  // Remount the toolbar on an explicit reset to discard any debounced search.
  const [resetKey, setResetKey] = React.useState(0);
  const expandedBaseId = React.useId();
  const { reorder, rows } = useRowOrderDataTable({
    edges,
    onReorder: reorderable?.onReorder,
  });
  // Memoized on the rows so the selection context does not change every render.
  const rowIds = React.useMemo(() => rows.map(row => row.id), [rows]);
  const enteringRowIds = useEnteringRowIdsDataTable(rowIds);
  const tableRef = React.useRef<HTMLTableElement>(null);
  useColumnGlideDataTable(tableRef, rows);
  const expansion = useRowExpansionDataTable({
    defaultExpanded: expandable?.defaultExpanded,
    rowIds,
  });
  const canExpand = (row: T) =>
    expandable !== undefined && (expandable.canExpand?.(row) ?? true);
  const expandedIdOf = (row: T) => `${expandedBaseId}expanded-${row.id}`;
  const allColumns = withControlColumns({
    columns: customRow ? [customRowColumn(customRow)] : columns,
    expansion: expandable
      ? {
          canExpand,
          expandedIdOf,
          isExpanded: expansion.isExpanded,
          toggle: expansion.toggle,
        }
      : undefined,
    reorderable: Boolean(reorderable),
    selectable: Boolean(bulkActions),
  });
  const hasHead =
    !customRow ||
    bulkActions !== undefined ||
    expandable !== undefined ||
    reorderable !== undefined;

  const renderRow = (row: T, animated = false) => (
    <RowDataTable
      columns={allColumns}
      expandable={expandable}
      expanded={canExpand(row) && expansion.isExpanded(row.id)}
      expandedId={expandedIdOf(row)}
      motion={animated ? { entering: enteringRowIds.has(row.id) } : undefined}
      row={row}
      rowOpens={rowOpens}
      rows={rows}
      selectable={Boolean(bulkActions)}
    />
  );

  const renderBody = () => {
    if (rows.length === 0) {
      return (
        <EmptyBodyDataTable
          colSpan={allColumns.length}
          customNoResults={{
            ...customNoResults,
            footer:
              customNoResults?.footer ??
              ((search && searchParams.has("search")) ||
              filters?.some(filter =>
                filter.single
                  ? filterSelectionOf(filter, searchParams).length > 0
                  : searchParams.has(filter.id),
              ) ? (
                <ClearTableFilters
                  filters={filters}
                  onReset={() => setResetKey(value => value + 1)}
                  search={search}
                />
              ) : null),
          }}
        />
      );
    }

    if (reorderable) {
      return (
        <React.Suspense
          fallback={
            <ReorderFallbackBodyDataTable renderRow={renderRow} rows={rows} />
          }
        >
          <ReorderableBodyDataTable
            disabled={
              reorderable.disabled === true ||
              !isTableInStoredOrder(searchParams, {
                defaultOrder: {
                  column: String(order.defaultOrder.column),
                  order: order.defaultOrder.order,
                },
                filterIds: filters?.map(filter => filter.id) ?? [],
              })
            }
            onMove={reorder}
            rows={rows.map(row => ({
              content: renderRow(row),
              id: row.id,
              label: reorderable.getRowLabel?.(row),
            }))}
          />
        </React.Suspense>
      );
    }

    if (groupBy) {
      return (
        <MotionFeatures withLayoutAndDrag>
          <LayoutGroup>
            {groupRowsDataTable(rows, groupBy.key).map(group => (
              <TableBody key={group.key}>
                <GroupHeadingRowDataTable
                  colSpan={allColumns.length}
                  group={group}
                  label={groupBy.label}
                />
                {group.rows.map(row => (
                  <React.Fragment key={row.id}>
                    {renderRow(row, true)}
                  </React.Fragment>
                ))}
              </TableBody>
            ))}
          </LayoutGroup>
        </MotionFeatures>
      );
    }

    return (
      <MotionFeatures withLayoutAndDrag>
        <LayoutGroup>
          <TableBody>
            {rows.map(row => (
              <React.Fragment key={row.id}>
                {renderRow(row, true)}
              </React.Fragment>
            ))}
          </TableBody>
        </LayoutGroup>
      </MotionFeatures>
    );
  };

  const pagination = pageInfo ? (
    <PaginationDataTable
      pageInfo={pageInfo}
      pageSizeOptions={pageSizeOptions}
    />
  ) : null;

  const table = (
    <div className={tableSurfaceClassName}>
      {header !== undefined && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2">
          {header}
        </div>
      )}

      <ToolbarDataTable
        filters={filters}
        filtersLayout={filtersLayout}
        key={resetKey}
        search={search}
        searchPlaceholder={searchPlaceholder}
      />

      {/* The table scrolls, never the page: `<main>` has `min-width: auto`, so
          only a grid track with a definite width lets `overflow-x-auto` work. */}
      <div className={tablePanelClassName}>
        <div
          className={expandable || rows.length === 0 ? "@container" : undefined}
        >
          <Table
            {...props}
            className={cn(tableColumnsClassName, props.className)}
            ref={tableRef}
          >
            {hasHead && (
              <HeadRowDataTable
                columns={allColumns}
                order={order}
                searchParams={searchParams}
              />
            )}

            {renderBody()}
          </Table>
        </div>
      </div>

      {bulkActions && bulkActionsPlacement === "footer" ? (
        <BulkActionsFooterDataTable actions={bulkActions}>
          {pagination}
        </BulkActionsFooterDataTable>
      ) : (
        pagination
      )}
    </div>
  );

  if (!bulkActions) {
    return <TooltipGroup>{table}</TooltipGroup>;
  }

  return (
    <TooltipGroup>
      <SelectionProviderDataTable rowIds={rowIds}>
        {table}
        {bulkActionsPlacement === "floating" && (
          <BulkActionsDataTable actions={bulkActions} />
        )}
      </SelectionProviderDataTable>
    </TooltipGroup>
  );
}
