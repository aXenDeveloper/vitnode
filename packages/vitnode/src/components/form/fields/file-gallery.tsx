import type { Announcements } from "@dnd-kit/core";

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
import { DotsSixVerticalIcon, XIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useReducedMotion } from "motion/react";
import { useTranslations } from "use-intl";

import { AttachmentAction } from "@/components/ui/attachment";
import { TooltipWithContent } from "@/components/ui/tooltip";

import type { AutoFormFileValue } from "./file-shared";

import { fileGalleryDrop } from "./file-order";
import { FileCard, FileCardFailed, FileCardSkeleton } from "./file-shared";

/** One row of the gallery: a file the form holds, or an upload still running. */
export type FileGalleryRow =
  | {
      file: AutoFormFileValue | null;
      id: number;
      kind: "file";
    }
  | {
      kind: "failed";
      message: string;
      name: string;
      order: number;
      progress?: null | number;
    }
  | {
      kind: "pending";
      name: string;
      order: number;
      progress: null | number;
      secondsLeft?: number;
      size: number;
    };

export interface FileGalleryProps {
  canRemove: boolean;
  onCancel?: (order: number) => void;
  onDismiss?: (order: number) => void;
  onRemove: (id: number) => void;
  onReorder: (ids: number[]) => void;
  onRetry?: (order: number) => void;
  ordered: boolean;
  rows: FileGalleryRow[];
}

/** New uploads slide in one after another, the fifth and later together. */
const ENTER_STAGGER_MS = 50;
const ENTER_STAGGER_MAX = 4;

const dragHandleClassName =
  "text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 -ms-0.5 flex size-7 pointer-coarse:size-10 shrink-0 cursor-grab touch-none items-center justify-center rounded-md transition-colors focus-visible:ring-2 focus-visible:outline-none active:cursor-grabbing";

/** What the row is called out loud: the file's name, or that it has none. */
const useRowName = () => {
  const t = useTranslations("core.global.file");

  return (row: FileGalleryRow): string =>
    row.kind === "file" ? (row.file?.name ?? t("stored")) : row.name;
};

const RemoveAction = ({
  disabled,
  name,
  onClick,
}: {
  disabled: boolean;
  name: string;
  onClick: () => void;
}) => {
  const t = useTranslations("core.global.file");

  return (
    <AttachmentAction
      aria-label={t("remove_named", { name })}
      disabled={disabled}
      onClick={onClick}
      type="button"
    >
      <XIcon aria-hidden />
    </AttachmentAction>
  );
};

const SortableFileRow = ({
  file,
  id,
  name,
  onRemove,
  removable,
}: {
  file: AutoFormFileValue | null;
  id: number;
  name: string;
  onRemove: () => void;
  removable: boolean;
}) => {
  const t = useTranslations("core.global.file");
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
    id,
    transition: shouldReduceMotion ? null : undefined,
  });

  return (
    <li
      className={cn("relative", isDragging && "z-10")}
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      <div
        className={cn(
          "ease-fluid rounded-xl transition-[scale,box-shadow] duration-150 motion-reduce:transition-none",
          isDragging &&
            "bg-card text-card-foreground shadow-lg motion-safe:scale-101",
        )}
      >
        <FileCard
          file={file ?? { id, name, size: 0, url: "" }}
          leading={
            <TooltipWithContent text={t("reorder", { name })}>
              <button
                aria-label={t("reorder", { name })}
                className={dragHandleClassName}
                data-slot="file-drag-handle"
                ref={setActivatorNodeRef}
                type="button"
                {...attributes}
                {...listeners}
              >
                <DotsSixVerticalIcon aria-hidden className="size-4" />
              </button>
            </TooltipWithContent>
          }
        >
          <RemoveAction disabled={!removable} name={name} onClick={onRemove} />
        </FileCard>
      </div>
    </li>
  );
};

export const FileGallery = ({
  canRemove,
  onCancel,
  onDismiss,
  onRemove,
  onReorder,
  onRetry,
  ordered,
  rows,
}: FileGalleryProps) => {
  const t = useTranslations("core.global.file");
  const rowName = useRowName();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 200, tolerance: 8 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const ids = rows.flatMap(row => (row.kind === "file" ? [row.id] : []));
  const isSortable = ordered && ids.length > 1;

  const nameOf = (id: number): string => {
    const row = rows.find(entry => entry.kind === "file" && entry.id === id);

    return row ? rowName(row) : t("stored");
  };
  const spoken = (activeId: number, overId: number) => ({
    name: nameOf(activeId),
    position: ids.indexOf(overId) + 1,
    total: ids.length,
  });

  const announcements: Announcements = {
    onDragCancel: ({ active }) =>
      t("reorder_cancelled", spoken(Number(active.id), Number(active.id))),
    onDragEnd: ({ active, over }) =>
      over
        ? t("reorder_ended", spoken(Number(active.id), Number(over.id)))
        : undefined,
    onDragOver: ({ active, over }) =>
      over
        ? t("reorder_over", spoken(Number(active.id), Number(over.id)))
        : undefined,
    onDragStart: ({ active }) =>
      t("reorder_started", spoken(Number(active.id), Number(active.id))),
  };

  const pendingIndices = new Map(
    rows
      .filter(row => row.kind === "pending")
      .map((row, index) => [row.order, index]),
  );

  const list = (
    <ul
      className="not-prose flex min-w-0 flex-col divide-y"
      data-slot="file-list"
    >
      {rows.map(row => {
        const name = rowName(row);

        const leadingSpacer = isSortable ? (
          <span className="size-7 pointer-coarse:size-10" />
        ) : undefined;

        if (row.kind === "pending") {
          const delay =
            Math.min(pendingIndices.get(row.order) ?? 0, ENTER_STAGGER_MAX) *
            ENTER_STAGGER_MS;

          return (
            <li key={`pending-${row.order}`}>
              <FileCardSkeleton
                className="animate-in fade-in-0 fill-mode-backwards ease-fluid motion-safe:slide-in-from-top-1 duration-200"
                leading={leadingSpacer}
                name={row.name}
                onCancel={onCancel ? () => onCancel(row.order) : undefined}
                progress={row.progress}
                secondsLeft={row.secondsLeft}
                size={row.size}
                style={{ animationDelay: `${delay}ms` }}
              />
            </li>
          );
        }

        if (row.kind === "failed") {
          return (
            <li key={`failed-${row.order}`}>
              <FileCardFailed
                message={row.message}
                name={row.name}
                onDismiss={() => onDismiss?.(row.order)}
                onRetry={onRetry ? () => onRetry(row.order) : undefined}
                progress={row.progress}
              />
            </li>
          );
        }

        if (isSortable) {
          return (
            <SortableFileRow
              file={row.file}
              id={row.id}
              key={row.id}
              name={name}
              onRemove={() => onRemove(row.id)}
              removable={canRemove}
            />
          );
        }

        return (
          <li key={row.id}>
            <FileCard file={row.file ?? { id: row.id, name, size: 0, url: "" }}>
              <RemoveAction
                disabled={!canRemove}
                name={name}
                onClick={() => onRemove(row.id)}
              />
            </FileCard>
          </li>
        );
      })}
    </ul>
  );

  if (!isSortable) return list;

  return (
    <DndContext
      accessibility={{
        announcements,
        screenReaderInstructions: { draggable: t("reorder_instructions") },
      }}
      collisionDetection={closestCenter}
      modifiers={[restrictToVerticalAxis, restrictToParentElement]}
      onDragEnd={event => {
        const next = fileGalleryDrop(ids, event);
        if (next) onReorder(next);
      }}
      sensors={sensors}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        {list}
      </SortableContext>
    </DndContext>
  );
};
