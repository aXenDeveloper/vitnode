import type {
  Announcements,
  DragEndEvent,
  DragMoveEvent,
  DragOverEvent,
  DragStartEvent,
} from "@dnd-kit/core";

import {
  KeyboardSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import React from "react";
import { useTranslations } from "use-intl";

import { FinePointerSensor } from "@/lib/dnd/sensors";

import type { ModcpBoardReport, ModcpBoardStatus } from "../modcp-query";
import type { BoardPlace } from "./board-moves";
import type { BoardColumns } from "./use-board-columns";

import { boardCoordinates, columnStatusOf, reportIdOf } from "./board-dnd";
import { placeAt } from "./board-moves";
import { columnSlots } from "./board-slots";

// Stable options: new ones would hand every card a new drag context, and
// re-render it, each time the board renders.
const POINTER_SENSOR = { activationConstraint: { distance: 8 } };
const TOUCH_SENSOR = { activationConstraint: { delay: 200, tolerance: 8 } };
const KEYBOARD_SENSOR = { coordinateGetter: boardCoordinates };

interface BoardTarget {
  /** Counted without the dragged card. */
  index: number;
  status: ModcpBoardStatus;
}

/** The card being dragged, where it would land, and what a screen reader hears. */
export const useBoardDrag = ({
  boardRef,
  columns: { allRows, columns, counts },
  move,
  prepareFlip,
}: {
  boardRef: React.RefObject<HTMLDivElement | null>;
  columns: BoardColumns;
  move: (
    row: ModcpBoardReport,
    to: ModcpBoardStatus,
    place: BoardPlace | null,
  ) => Promise<void>;
  prepareFlip: () => void;
}) => {
  const t = useTranslations("core.moderation");
  const [activeId, setActiveId] = React.useState<null | number>(null);
  const [target, setTarget] = React.useState<BoardTarget | null>(null);
  const [dragHeight, setDragHeight] = React.useState(0);
  // What the screen reader hears next, so it outlives the drag's own state.
  const targetRef = React.useRef<BoardTarget | null>(null);
  const active =
    activeId === null
      ? null
      : (allRows.find(row => row.id === activeId) ?? null);

  const sensors = useSensors(
    useSensor(FinePointerSensor, POINTER_SENSOR),
    useSensor(TouchSensor, TOUCH_SENSOR),
    useSensor(KeyboardSensor, KEYBOARD_SENSOR),
  );

  const statusName = (status: ModcpBoardStatus) => t(`statuses.${status}`);

  const othersIn = (status: ModcpBoardStatus, id: number) =>
    columns[status].filter(row => row.id !== id);

  const describe = (key: "dropped" | "over", id: number): string => {
    const at = targetRef.current;
    if (at === null) return t("modcp.reports.board.dnd.outside", { id });
    const isOwnColumn = columns[at.status].some(row => row.id === id);

    return t(`modcp.reports.board.dnd.${key}`, {
      column: statusName(at.status),
      id,
      position: at.index + 1,
      total: counts[at.status] + (isOwnColumn ? 0 : 1),
    });
  };

  const announcements: Announcements = {
    onDragCancel: ({ active: dragged }) =>
      t("modcp.reports.board.dnd.cancelled", {
        id: reportIdOf(dragged.id) ?? 0,
      }),
    onDragEnd: ({ active: dragged }) => {
      const id = reportIdOf(dragged.id) ?? 0;

      return targetRef.current === null
        ? t("modcp.reports.board.dnd.cancelled", { id })
        : describe("dropped", id);
    },
    onDragMove: ({ active: dragged }) =>
      describe("over", reportIdOf(dragged.id) ?? 0),
    onDragOver: ({ active: dragged }) =>
      describe("over", reportIdOf(dragged.id) ?? 0),
    onDragStart: ({ active: dragged }) =>
      t("modcp.reports.board.dnd.picked_up", {
        id: reportIdOf(dragged.id) ?? 0,
      }),
  };

  const targetOf = ({
    active: dragged,
    over,
  }: Pick<DragOverEvent, "active" | "over">): BoardTarget | null => {
    const status = columnStatusOf(over?.id);
    const id = reportIdOf(dragged.id);
    const top = dragged.rect.current.translated?.top;
    const column = boardRef.current?.querySelector<HTMLElement>(
      `[data-board-column="${status}"]`,
    );
    if (status === null || id === null || top === undefined || !column) {
      return null;
    }

    return { index: columnSlots(column, id).indexAt(top), status };
  };

  const onDragStart = ({ active: dragged }: DragStartEvent) => {
    targetRef.current = null;
    setActiveId(reportIdOf(dragged.id));
    setDragHeight(dragged.rect.current.initial?.height ?? 0);
  };

  const track = (event: DragMoveEvent | DragOverEvent) => {
    const height = event.active.rect.current.initial?.height ?? 0;
    if (height !== dragHeight) setDragHeight(height);
    const next = targetOf(event);
    const last = targetRef.current;
    if (next?.status === last?.status && next?.index === last?.index) return;
    targetRef.current = next;
    prepareFlip();
    setTarget(next);
  };

  const reset = () => {
    prepareFlip();
    setActiveId(null);
    setTarget(null);
  };

  const onDragEnd = (event: DragEndEvent) => {
    const at = targetOf(event);
    const row = active;
    targetRef.current = at;
    reset();
    if (row === null || at === null) return;
    const from = columns[row.status].findIndex(({ id }) => id === row.id);
    if (at.status === row.status && at.index === from) return;
    void move(row, at.status, placeAt(othersIn(at.status, row.id), at.index));
  };

  return {
    active,
    announcements,
    dragHeight,
    onDragEnd,
    onDragStart,
    reset,
    sensors,
    target,
    track,
  };
};
