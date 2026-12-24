import { ArrowUpIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";

import type {
  AlignDataTable,
  DataTableProps,
  DataTableTMin,
} from "./data-table-content";

import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";
import { useDataTableUrl } from "./navigation";
import { readTableOrder, toggleTableOrder } from "./url-state";

export function OrderTableHeadDataTable<T extends DataTableTMin>({
  align,
  id,
  children,
  order: { defaultOrder },
}: Pick<DataTableProps<T>, "order"> & {
  align?: AlignDataTable;
  children: React.ReactNode;
  id: keyof T;
}) {
  const { isPending, navigate, searchParams } = useDataTableUrl();
  const column = id.toString();
  const fallback = {
    column: defaultOrder.column.toString(),
    order: defaultOrder.order,
  };
  const current = readTableOrder(searchParams, fallback);
  const isActive = current.column === column;

  return (
    <Button
      className={cn(
        "group/sort -mx-2 w-[calc(100%_+_--spacing(4))] justify-between px-2 text-xs focus-visible:-outline-offset-2",
        align === "right" && "flex-row-reverse",
        align === "center" && "justify-center",
        isActive && "text-card-foreground",
      )}
      data-testid={`table-order-${column}`}
      onClick={() => {
        navigate(
          toggleTableOrder(searchParams, { column, defaultOrder: fallback }),
        );
      }}
      size="sm"
      variant="ghost"
    >
      {children}
      {isPending ? (
        <Spinner size="sm" />
      ) : (
        <ArrowUpIcon
          aria-hidden
          className={cn(
            "ease-fluid size-3 transition-[opacity,rotate] duration-150 group-focus-visible/sort:transition-none motion-reduce:transition-opacity",
            isActive
              ? "text-primary"
              : "opacity-0 group-hover/sort:opacity-70 group-focus-visible/sort:opacity-70 pointer-coarse:opacity-70",
            isActive && current.order === "desc" && "rotate-180",
          )}
        />
      )}
    </Button>
  );
}
