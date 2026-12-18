import type { DndContextProps, UniqueIdentifier } from "@dnd-kit/core";

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  restrictToParentElement,
  restrictToVerticalAxis,
} from "@dnd-kit/modifiers";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { cn } from "cn";
import { useReducedMotion } from "motion/react";
import React from "react";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { ArrowDownIcon } from "@/icons/arrow-down";
import { ArrowUpIcon } from "@/icons/arrow-up";
import { DotsSixVerticalIcon } from "@/icons/dots-six-vertical";

import {
  FlipRowsContext,
  useFlipRows,
  useSkipFlipFromKeyboard,
} from "./use-flip-rows";

const subscribeToNothing = () => () => undefined;
const getAnnouncementContainer = () => document.body;
const getNoAnnouncementContainer = () => null;

/**
 * Sensors and screen-reader announcements shared by the editor's sortable
 * lists. `spoken` describes the dragged row and the place it is over.
 */
export const useSortableSetup = (
  spoken: (
    activeId: UniqueIdentifier,
    overId: UniqueIdentifier,
  ) => { name: string; position: number; total: number },
): Required<Pick<DndContextProps, "accessibility" | "sensors">> => {
  const t = useTranslations("admin.system.navigation.row");
  const container = React.useSyncExternalStore(
    subscribeToNothing,
    getAnnouncementContainer,
    getNoAnnouncementContainer,
  );
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 200, tolerance: 8 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  return {
    accessibility: {
      announcements: {
        onDragCancel: ({ active }) =>
          t("drag_cancelled", spoken(active.id, active.id)),
        onDragEnd: ({ active, over }) =>
          over ? t("drag_ended", spoken(active.id, over.id)) : undefined,
        onDragOver: ({ active, over }) =>
          over ? t("drag_over", spoken(active.id, over.id)) : undefined,
        onDragStart: ({ active }) =>
          t("drag_started", spoken(active.id, active.id)),
      },
      container: container ?? undefined,
      screenReaderInstructions: { draggable: t("drag_instructions") },
    },
    sensors,
  };
};

export const DragHandle = ({
  name,
  sortable: { attributes, listeners, setActivatorNodeRef },
}: {
  name: string;
  sortable: ReturnType<typeof useSortable>;
}) => {
  const t = useTranslations("admin.system.navigation.row");

  return (
    <Button
      aria-label={t("drag", { name })}
      className="cursor-grab touch-none active:cursor-grabbing"
      data-drag-handle=""
      ref={setActivatorNodeRef}
      size="icon-sm"
      type="button"
      variant="ghost"
      {...attributes}
      {...listeners}
    >
      <DotsSixVerticalIcon aria-hidden="true" />
    </Button>
  );
};

/** The controls a row renders to be reordered. */
export interface RowReorderControls {
  /** The drag handle: pointer, touch and keyboard (space, arrows, space). */
  handle: React.ReactNode;
  /** "Move up" and "Move down" buttons, for anyone who can't drag. */
  moveButtons: React.ReactNode;
}

/**
 * Where focus goes after a move: the moved row's same button, or its other
 * move button once the row reaches an end, so focus is never dropped on the
 * page when the row's DOM node is moved.
 */
const focusMoved = (
  list: HTMLElement | null,
  id: string,
  button: "down" | "up",
) => {
  const row = list?.querySelector<HTMLElement>(
    `[data-row-id="${globalThis.CSS.escape(id)}"]`,
  );
  if (!row) return;
  const own = row.querySelector<HTMLButtonElement>(`[data-move="${button}"]`);
  const other = row.querySelector<HTMLButtonElement>(
    `[data-move="${button === "up" ? "down" : "up"}"]`,
  );
  const target =
    own && !own.disabled
      ? own
      : other && !other.disabled
        ? other
        : row.querySelector<HTMLElement>("[data-drag-handle]");
  target?.focus();
};

const SortableRow = ({
  children,
  id,
  index,
  name,
  onMove,
  total,
}: {
  children: (
    controls: RowReorderControls,
    isDragging: boolean,
  ) => React.ReactElement;
  id: string;
  index: number;
  name: string;
  onMove: (from: number, to: number, button: "down" | "up") => void;
  total: number;
}) => {
  const t = useTranslations("admin.system.navigation.row");
  const reduceMotion = useReducedMotion();
  const skipFromKeyboard = useSkipFlipFromKeyboard();
  const sortable = useSortable({
    id,
    transition: reduceMotion
      ? null
      : { duration: 200, easing: "cubic-bezier(0.25, 1, 0.5, 1)" },
  });
  const { isDragging, setNodeRef, transform, transition } = sortable;

  const handle = <DragHandle name={name} sortable={sortable} />;
  const moveButtons = (
    <>
      <Button
        aria-label={t("move_up", { name })}
        data-move="up"
        disabled={index === 0}
        onClick={event => {
          skipFromKeyboard(event);
          onMove(index, index - 1, "up");
        }}
        size="icon-sm"
        type="button"
        variant="ghost"
      >
        <ArrowUpIcon aria-hidden="true" />
      </Button>
      <Button
        aria-label={t("move_down", { name })}
        data-move="down"
        disabled={index === total - 1}
        onClick={event => {
          skipFromKeyboard(event);
          onMove(index, index + 1, "down");
        }}
        size="icon-sm"
        type="button"
        variant="ghost"
      >
        <ArrowDownIcon aria-hidden="true" />
      </Button>
    </>
  );

  return (
    <li
      className={cn("relative", isDragging && "z-10")}
      data-row-id={id}
      ref={setNodeRef}
      style={{
        transform: CSS.Translate.toString(transform),
        transition: transition ?? undefined,
      }}
    >
      {children({ handle, moveButtons }, isDragging)}
    </li>
  );
};

/**
 * An ordered list of rows that can be reordered by dragging (mouse, touch or
 * keyboard on the handle) and by "Move up"/"Move down" buttons. Each move is
 * announced to screen readers, and focus stays on the control that moved
 * the row. Holds no state of its own: `onMove` reorders the caller's items.
 */
export const SortableRows = <T extends { id: string }>({
  children,
  className,
  items,
  label,
  nameOf,
  onMove,
}: {
  children: (
    item: T,
    index: number,
    controls: RowReorderControls,
    isDragging: boolean,
  ) => React.ReactElement;
  /** Classes of the list; rows are `gap-2` apart by default. */
  className?: string;
  items: readonly T[];
  /** The list's accessible name. */
  label: string;
  /** A row's name in announcements and control labels. */
  nameOf: (item: T) => string;
  onMove: (from: number, to: number) => void;
}) => {
  const t = useTranslations("admin.system.navigation.row");
  const contextId = React.useId();
  const listRef = React.useRef<HTMLOListElement>(null);
  const ids = items.map(item => item.id);
  const flip = useFlipRows(listRef, ids.join(" "));
  const [announcement, setAnnouncement] = React.useState("");
  const indexOf = (id: UniqueIdentifier) => ids.indexOf(String(id));
  const { accessibility, sensors } = useSortableSetup((activeId, overId) => {
    const item = items[indexOf(activeId)];

    return {
      name: item ? nameOf(item) : "",
      position: indexOf(overId) + 1,
      total: items.length,
    };
  });

  const moveByButton = (from: number, to: number, button: "down" | "up") => {
    const item = items[from];
    if (!item) return;
    onMove(from, to);
    // The row's node moved, which drops focus: put it back once rendered.
    requestAnimationFrame(() => {
      focusMoved(listRef.current, item.id, button);
    });
    setAnnouncement(
      t("moved", { name: nameOf(item), position: to + 1, total: items.length }),
    );
  };

  return (
    <>
      <DndContext
        accessibility={accessibility}
        collisionDetection={closestCenter}
        id={contextId}
        modifiers={[restrictToVerticalAxis, restrictToParentElement]}
        onDragEnd={({ active, over }) => {
          if (!over || active.id === over.id) return;
          const from = indexOf(active.id);
          const to = indexOf(over.id);
          if (from < 0 || to < 0) return;
          // The drag already moved every row; don't glide them again.
          flip.skipNext();
          onMove(from, to);
        }}
        sensors={sensors}
      >
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <FlipRowsContext value={flip}>
            <ol
              aria-label={label}
              className={cn("flex flex-col gap-2", className)}
              ref={listRef}
            >
              {items.map((item, index) => (
                <SortableRow
                  id={item.id}
                  index={index}
                  key={item.id}
                  name={nameOf(item)}
                  onMove={moveByButton}
                  total={items.length}
                >
                  {(controls, isDragging) =>
                    children(item, index, controls, isDragging)
                  }
                </SortableRow>
              ))}
            </ol>
          </FlipRowsContext>
        </SortableContext>
      </DndContext>
      <p aria-live="polite" className="sr-only" role="status">
        {announcement}
      </p>
    </>
  );
};
