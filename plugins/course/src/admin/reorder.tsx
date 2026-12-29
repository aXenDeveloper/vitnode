import type { ReactNode } from "react";

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  restrictToParentElement,
  restrictToVerticalAxis,
} from "@dnd-kit/modifiers";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CopyIcon,
  DotsSixVerticalIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import { ConfirmActionAlertDialog } from "@vitnode/core/components/confirm-action/confirm-action-alert-dialog";
import { Button } from "@vitnode/core/components/ui/button";
import { useReducedMotion } from "@vitnode/core/hooks/use-reduced-motion";
import { cn } from "cn";

import { useBuilder } from "./fields";

const Row = ({
  children,
  id,
  index,
  length,
  label,
  onRemove,
  duplicate,
  move,
}: {
  children: ReactNode;
  id: string;
  index: number;
  length: number;
  label: string;
  onRemove?: () => void;
  duplicate?: () => void;
  move: (to: number) => void;
}) => {
  const t = useBuilder();
  const reduced = useReducedMotion(true);
  const {
    attributes,
    listeners,
    transform,
    transition,
    setNodeRef,
    setActivatorNodeRef,
    isDragging,
  } = useSortable({ id, transition: reduced ? null : undefined });
  return (
    <li
      className={cn(
        "bg-card text-card-foreground relative flex min-w-0 flex-col gap-4 rounded-xl border p-3 sm:p-4",
        isDragging && "z-10 shadow-lg",
      )}
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <Button
            {...attributes}
            {...listeners}
            aria-label={t("move", { label })}
            className="cursor-grab touch-none active:cursor-grabbing"
            disabled={length === 1}
            ref={setActivatorNodeRef}
            size="icon-sm"
            type="button"
            variant="ghost"
          >
            <DotsSixVerticalIcon aria-hidden />
          </Button>
          <span className="truncate text-sm font-semibold" title={label}>
            {label}
          </span>
        </div>
        <div className="flex items-center gap-1 pointer-coarse:gap-3">
          {length > 1 && (
            <>
              <Button
                aria-label={t("up", { label })}
                disabled={!index}
                onClick={() => move(index - 1)}
                size="icon-sm"
                type="button"
                variant="ghost"
              >
                <ArrowUpIcon aria-hidden />
              </Button>
              <Button
                aria-label={t("down", { label })}
                disabled={index === length - 1}
                onClick={() => move(index + 1)}
                size="icon-sm"
                type="button"
                variant="ghost"
              >
                <ArrowDownIcon aria-hidden />
              </Button>
            </>
          )}
          {duplicate && (
            <Button
              aria-label={t("duplicate", { label })}
              onClick={duplicate}
              size="icon-sm"
              type="button"
              variant="ghost"
            >
              <CopyIcon aria-hidden weight="duotone" />
            </Button>
          )}
          {onRemove && (
            <ConfirmActionAlertDialog
              title={t("removeTitle", { label })}
              description={t("removeDesc")}
              textSubmit={t("remove")}
              onSubmit={({ onClose }) => {
                onClose();
                onRemove();
              }}
            >
              <Button
                aria-label={t("removeItem", { label })}
                size="icon-sm"
                type="button"
                variant="ghost"
              >
                <TrashIcon aria-hidden weight="duotone" />
              </Button>
            </ConfirmActionAlertDialog>
          )}
        </div>
      </div>
      {children}
    </li>
  );
};

/** Keep IDs stable for editor focus while moving sections, lessons or their blocks. */
export const Reorder = <T,>({
  rows,
  idOf,
  label,
  onChange,
  render,
  duplicate,
  canRemove,
}: {
  rows: T[];
  idOf: (item: T) => string;
  label: (item: T, index: number) => string;
  onChange: (rows: T[]) => void;
  render: (item: T, update: (next: T) => void, index: number) => ReactNode;
  duplicate?: (item: T) => T;
  canRemove?: (item: T) => boolean;
}) => {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const ids = rows.map(idOf);
  return (
    <DndContext
      collisionDetection={closestCenter}
      modifiers={[restrictToVerticalAxis, restrictToParentElement]}
      sensors={sensors}
      onDragEnd={({ active, over }) => {
        if (!over || active.id === over.id) return;
        const from = ids.indexOf(String(active.id));
        const to = ids.indexOf(String(over.id));
        if (from >= 0 && to >= 0) onChange(arrayMove(rows, from, to));
      }}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ol className="flex min-w-0 flex-col gap-3">
          {rows.map((row, index) => (
            <Row
              key={idOf(row)}
              id={idOf(row)}
              index={index}
              length={rows.length}
              label={label(row, index)}
              onRemove={
                canRemove && !canRemove(row)
                  ? undefined
                  : () => onChange(rows.toSpliced(index, 1))
              }
              duplicate={
                duplicate
                  ? () => onChange(rows.toSpliced(index + 1, 0, duplicate(row)))
                  : undefined
              }
              move={to => onChange(arrayMove(rows, index, to))}
            >
              {render(row, next => onChange(rows.with(index, next)), index)}
            </Row>
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  );
};
