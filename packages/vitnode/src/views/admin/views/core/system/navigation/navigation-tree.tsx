import {
  closestCenter,
  defaultDropAnimationSideEffects,
  DndContext,
  DragOverlay,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { DotsSixVerticalIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useReducedMotion } from "motion/react";
import React from "react";

import type {
  DraftHeaderItem,
  DraftLink,
  HeaderTreeRow,
} from "./navigation-model";

import { headerDropDepth, headerTreeRows } from "./navigation-model";
import { DragHandle, useSortableSetup } from "./navigation-rows";
import { FlipRowsContext, useFlipRows } from "./use-flip-rows";

/** How far right a row is dragged to go one level deeper. */
const INDENT_PX = 24;

/** The width of one level of indent, as a dropdown link is drawn. */
const LEVEL_PX = 22;

/** The strong ease-out of every motion in the tree. */
const EASE_OUT = "cubic-bezier(0.32, 0.72, 0, 1)";

const TreeItem = ({
  after,
  children,
  depth,
  id,
  name,
  projectedDepth,
}: {
  /** Below the row, moving with it: e.g. "Add link" under a dropdown. */
  after?: React.ReactNode;
  children: (handle: React.ReactNode) => React.ReactElement;
  depth: 0 | 1;
  id: string;
  name: string;
  /** Where the row lands while it is the one being dragged. */
  projectedDepth: 0 | 1;
}) => {
  const reduceMotion = useReducedMotion();
  const sortable = useSortable({
    id,
    transition: reduceMotion ? null : { duration: 200, easing: EASE_OUT },
  });
  const { isDragging, setNodeRef, transform, transition } = sortable;
  const handle = <DragHandle name={name} sortable={sortable} />;

  return (
    <li
      className={cn(
        "relative",
        depth === 1 && !isDragging && "ms-[1.1rem] border-s ps-1",
      )}
      data-row-id={id}
      ref={setNodeRef}
      style={{
        transform: transform
          ? `translate3d(0, ${String(transform.y)}px, 0)`
          : undefined,
        transition: transition ?? undefined,
      }}
    >
      {isDragging ? (
        // Where the row will land: it slides to the level the drag picks,
        // while the row itself floats with the pointer.
        <div aria-hidden="true" className="h-10 overflow-hidden">
          <div
            className="border-primary/50 bg-primary/5 h-full rounded-lg border border-dashed motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-out"
            style={{
              transform: `translateX(${String(projectedDepth * LEVEL_PX)}px)`,
            }}
          />
        </div>
      ) : (
        <>
          {children(handle)}
          {after}
        </>
      )}
    </li>
  );
};

/** The grip of the floating row: the same look, nothing to press. */
const OverlayHandle = () => (
  <span className="text-foreground flex size-8 shrink-0 cursor-grabbing items-center justify-center">
    <DotsSixVerticalIcon aria-hidden="true" className="size-4" />
  </span>
);

/**
 * The header links as one sortable tree: each dropdown followed by its links,
 * one level deep. The dragged row floats with the pointer while a dashed
 * placeholder shows where it lands: up or down picks its place, sideways its
 * depth - right, under the link above, to put it into that dropdown; left to
 * take it out. A dropdown drags with its links and never nests. Pointer,
 * touch and keyboard (space, arrows, space) drag through the handle, and
 * every step is announced to screen readers. Holds only the drag in
 * progress: `onDrop` changes the caller's header.
 */
export const SortableHeaderTree = ({
  after,
  children,
  header,
  label,
  nameOf,
  onDrop,
}: {
  /** Rendered under a row, moving with it: e.g. "Add link" under a dropdown. */
  after?: (
    row: HeaderTreeRow,
    next: HeaderTreeRow | undefined,
  ) => React.ReactNode;
  children: (
    row: HeaderTreeRow,
    handle: React.ReactNode,
    isDragging: boolean,
  ) => React.ReactElement;
  header: readonly DraftHeaderItem[];
  /** The list's accessible name. */
  label: string;
  nameOf: (link: DraftLink) => string;
  onDrop: (activeId: string, overId: string, depth: 0 | 1) => void;
}) => {
  const contextId = React.useId();
  const [drag, setDrag] = React.useState<null | {
    activeId: string;
    offsetX: number;
    overId: string;
  }>(null);

  const all = headerTreeRows(header);
  const listRef = React.useRef<HTMLOListElement>(null);
  // Every row with its depth, so a nest or an unnest glides as well.
  const flip = useFlipRows(
    listRef,
    all.map(row => `${row.id}:${String(row.depth)}`).join(" "),
  );
  const dragged = header.find(item => item.id === drag?.activeId);
  // A dropdown's links are tucked under it while it is dragged.
  const carried = new Set(dragged?.items.map(child => child.id));
  const rows = all.filter(row => !carried.has(row.id));
  const canNest = (dragged?.items.length ?? 0) === 0;
  const activeRow = all.find(row => row.id === drag?.activeId);
  const reduceMotion = useReducedMotion();
  const projected =
    drag === null
      ? null
      : headerDropDepth(
          rows,
          drag.activeId,
          drag.overId,
          Math.round(drag.offsetX / INDENT_PX),
          { canNest },
        );
  const ids = rows.map(row => row.id);
  const { accessibility, sensors } = useSortableSetup((activeId, overId) => {
    const row = rows.find(candidate => candidate.id === String(activeId));

    return {
      name: row ? nameOf(row.link) : "",
      position: ids.indexOf(String(overId)) + 1,
      total: rows.length,
    };
  });

  return (
    <DndContext
      accessibility={accessibility}
      collisionDetection={closestCenter}
      id={contextId}
      onDragCancel={() => {
        setDrag(null);
      }}
      onDragEnd={({ active, over }) => {
        if (over && projected !== null) {
          // The drag and its drop animation already moved every row. A drop
          // back in place changes nothing, so there is no glide to skip.
          if (over.id !== active.id || projected !== activeRow?.depth) {
            flip.skipNext();
          }
          onDrop(String(active.id), String(over.id), projected);
        }
        setDrag(null);
      }}
      onDragMove={({ delta }) => {
        setDrag(current =>
          current === null || current.offsetX === delta.x
            ? current
            : { ...current, offsetX: delta.x },
        );
      }}
      onDragOver={({ over }) => {
        setDrag(current =>
          current === null || !over
            ? current
            : { ...current, overId: String(over.id) },
        );
      }}
      onDragStart={({ active }) => {
        setDrag({
          activeId: String(active.id),
          offsetX: 0,
          overId: String(active.id),
        });
      }}
      sensors={sensors}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <FlipRowsContext value={flip}>
          <ol
            aria-label={label}
            className="flex flex-col gap-0.5"
            ref={listRef}
          >
            {rows.map((row, index) => (
              <TreeItem
                after={after?.(row, rows[index + 1])}
                depth={row.depth}
                id={row.id}
                key={row.id}
                name={nameOf(row.link)}
                projectedDepth={projected ?? row.depth}
              >
                {handle => children(row, handle, false)}
              </TreeItem>
            ))}
          </ol>
        </FlipRowsContext>
      </SortableContext>
      <DragOverlay
        dropAnimation={
          reduceMotion
            ? null
            : {
                duration: 180,
                easing: EASE_OUT,
                sideEffects: defaultDropAnimationSideEffects({
                  styles: { active: { opacity: "0" } },
                }),
              }
        }
      >
        {activeRow ? (
          <div className="relative cursor-grabbing">
            {children(activeRow, <OverlayHandle />, true)}
            {carried.size > 0 ? (
              <span
                aria-hidden="true"
                className="bg-primary text-primary-foreground absolute -top-2 -right-2 flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-medium tabular-nums"
              >
                +{carried.size}
              </span>
            ) : null}
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
};
