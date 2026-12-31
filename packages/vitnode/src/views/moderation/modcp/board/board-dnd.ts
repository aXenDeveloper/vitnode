import type {
  CollisionDetection,
  KeyboardCoordinateGetter,
} from "@dnd-kit/core";

import { pointerWithin, rectIntersection } from "@dnd-kit/core";

import type { ModcpBoardStatus } from "../modcp-query";

import { MODCP_BOARD_STATUSES } from "../modcp-query";
import { columnSlots } from "./board-slots";

const COLUMN_PREFIX = "column-";

export const columnDropId = (status: ModcpBoardStatus): string =>
  `${COLUMN_PREFIX}${status}`;

export const reportIdOf = (id: number | string): null | number => {
  const match = /^report-(\d+)$/.exec(String(id));

  return match ? Number(match[1]) : null;
};

export const columnStatusOf = (
  id: null | number | string | undefined,
): ModcpBoardStatus | null => {
  if (id === null || id === undefined) return null;
  const value = String(id);
  if (!value.startsWith(COLUMN_PREFIX)) return null;
  const status = value.slice(COLUMN_PREFIX.length);

  return (MODCP_BOARD_STATUSES as readonly string[]).includes(status)
    ? (status as ModcpBoardStatus)
    : null;
};

const ARROW_STEP: Record<string, -1 | 1> = {
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -1,
};

/** Up and down step through a column's slots, left and right change column. */
export const boardCoordinates: KeyboardCoordinateGetter = (
  event,
  { context: { active, collisionRect, droppableContainers, droppableRects } },
) => {
  const step = ARROW_STEP[event.code];
  const id = active === null ? null : reportIdOf(active.id);
  if (step === undefined || !collisionRect || id === null) return undefined;
  event.preventDefault();

  const columns = droppableContainers
    .getEnabled()
    .flatMap(container => {
      const rect = droppableRects.get(container.id);
      const node = container.node.current;

      return rect && node ? [{ node, rect }] : [];
    })
    .sort(
      (left, right) =>
        left.rect.left - right.rect.left || left.rect.top - right.rect.top,
    );

  const centerX = collisionRect.left + collisionRect.width / 2;
  const centerY = collisionRect.top + collisionRect.height / 2;
  const current = columns.findIndex(
    ({ rect }) =>
      centerX >= rect.left &&
      centerX <= rect.left + rect.width &&
      centerY >= rect.top &&
      centerY <= rect.top + rect.height,
  );
  const from = columns[current];
  const next =
    columns[Math.min(columns.length - 1, Math.max(0, current + step))];
  if (!next) return undefined;

  const goTo = ({ rect }: (typeof columns)[number], y: number | undefined) => ({
    x: rect.left + (rect.width - collisionRect.width) / 2,
    y: y ?? collisionRect.top,
  });
  const nextSlots = columnSlots(next.node, id);

  if (event.code === "ArrowLeft" || event.code === "ArrowRight" || !from) {
    return goTo(next, nextSlots.tops[nextSlots.indexAt(collisionRect.top)]);
  }

  const slots = columnSlots(from.node, id);
  const y = slots.tops[slots.indexAt(collisionRect.top) + step];
  if (y !== undefined) return goTo(from, y);
  // On a narrow screen the columns are stacked, so the next one is just past.
  if (next === from || next.rect.left !== from.rect.left) return undefined;

  return goTo(next, step === 1 ? nextSlots.tops[0] : nextSlots.tops.at(-1));
};

export const collisionDetection: CollisionDetection = args => {
  const within = pointerWithin(args);

  return within.length > 0 ? within : rectIntersection(args);
};
