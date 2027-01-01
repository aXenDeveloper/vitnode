import type { CollisionDetection } from "@dnd-kit/core";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { DotsSixVerticalIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useReducedMotion } from "motion/react";
import React from "react";
import { useTranslations } from "use-intl";

import type { DataTableRowId } from "@/components/table/data-table-content";

import { ReorderProviderDataTable } from "@/components/table/reorder";
import { Button } from "@/components/ui/button";

interface SortableRecord {
  id: DataTableRowId;
}

interface SortableListProps<T extends SortableRecord> {
  /** See {@link ReorderProviderDataTable}. Defaults to `true`. */
  autoScroll?: boolean;
  itemClassName: string;
  items: T[];
  labelOf: (item: T) => string;
  onMove: (activeId: DataTableRowId, overId: DataTableRowId) => void;
  renderItem: (item: T, handle: React.ReactNode) => React.ReactNode;
}

const SortableItem = <T extends SortableRecord>({
  className,
  label,
  render,
  item,
}: {
  className: string;
  item: T;
  label: string;
  render: SortableListProps<T>["renderItem"];
}) => {
  const t = useTranslations("core.global.data_table");
  const shouldReduceMotion = useReducedMotion();
  const {
    attributes,
    isDragging,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    transform,
    transition,
  } = useSortable({
    id: item.id,
    transition: shouldReduceMotion
      ? null
      : { duration: 200, easing: "cubic-bezier(0.25, 1, 0.5, 1)" },
  });

  return (
    <li
      className={cn(className, isDragging && "relative z-10 shadow-lg")}
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      {render(
        item,
        <Button
          aria-label={t("reorder_row", { name: label })}
          className="text-muted-foreground cursor-grab touch-none active:cursor-grabbing"
          ref={setActivatorNodeRef}
          size="icon-sm"
          variant="ghost"
          {...attributes}
          {...listeners}
        >
          <DotsSixVerticalIcon aria-hidden="true" />
        </Button>,
      )}
    </li>
  );
};

// A tall panel's center can never reach a collapsed sibling at the list edge.
// Move past a sibling once the leading edge crosses its midpoint.
const panelCollision: CollisionDetection = ({
  active,
  collisionRect,
  droppableRects,
}) => {
  const start = droppableRects.get(active.id);
  if (!start) return [];
  const down = collisionRect.top > start.top;
  let target = active.id;
  let boundary = down ? start.bottom : start.top;
  for (const [id, rect] of droppableRects) {
    const middle = rect.top + rect.height / 2;
    if (
      down
        ? middle > boundary && middle <= collisionRect.bottom
        : middle < boundary && middle >= collisionRect.top
    ) {
      target = id;
      boundary = middle;
    }
  }
  return [{ id: target }];
};

/** A sortable list of records with keyboard and touch drag handles. Loaded on its own, since it brings dnd-kit. */
const SortableList = <T extends SortableRecord>({
  autoScroll,
  itemClassName,
  labelOf,
  onMove,
  renderItem,
  items,
}: SortableListProps<T>) => (
  <ReorderProviderDataTable
    autoScroll={autoScroll}
    collisionDetection={panelCollision}
    ids={items.map(({ id }) => id)}
    labelOf={id => {
      const item = items.find(item => item.id === id);

      return item ? labelOf(item) : undefined;
    }}
    onMove={onMove}
  >
    {items.map(item => (
      <SortableItem
        className={itemClassName}
        item={item}
        key={item.id}
        label={labelOf(item)}
        render={renderItem}
      />
    ))}
  </ReorderProviderDataTable>
);

export default SortableList;
