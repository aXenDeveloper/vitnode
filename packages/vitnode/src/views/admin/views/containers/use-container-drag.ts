import type {
  Announcements,
  DndContextProps,
  DragEndEvent,
  DragMoveEvent,
  DragOverEvent,
  DragStartEvent,
  KeyboardCoordinateGetter,
  UniqueIdentifier,
} from "@dnd-kit/core";

import {
  KeyboardSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import React from "react";
import { useTranslations } from "use-intl";

import { FinePointerSensor } from "@/lib/dnd/sensors";

import type { ContainerDropProjection } from "./container-tree";
import type { ContainerTree } from "./use-container-tree";

import {
  CONTAINER_INDENTATION_PX,
  containerDescendants,
  projectContainerDrop,
} from "./container-tree";

const containerKeyboardCoordinates: KeyboardCoordinateGetter = (
  event,
  args,
) => {
  if (event.code === "ArrowLeft" || event.code === "ArrowRight") {
    event.preventDefault();

    return {
      x:
        args.currentCoordinates.x +
        (event.code === "ArrowRight"
          ? CONTAINER_INDENTATION_PX
          : -CONTAINER_INDENTATION_PX),
      y: args.currentCoordinates.y,
    };
  }

  return sortableKeyboardCoordinates(event, args);
};

const subscribeToNothing = () => () => undefined;
const getAnnouncementContainer = () => document.body;
const getNoAnnouncementContainer = () => null;

/** Dragging a container up, down, in and out, and what is said about it. */
export const useContainerDrag = ({
  commitMove,
  nameOf,
  ordered,
  recordOf,
  rules,
  shown,
}: ContainerTree) => {
  const t = useTranslations("core.containers");
  const [activeId, setActiveId] = React.useState<null | number>(null);
  const [overId, setOverId] = React.useState<null | number>(null);
  const [offsetLeft, setOffsetLeft] = React.useState(0);
  const announcementContainer = React.useSyncExternalStore(
    subscribeToNothing,
    getAnnouncementContainer,
    getNoAnnouncementContainer,
  );

  const activeDescendants = React.useMemo(
    () => (activeId === null ? [] : containerDescendants(ordered, activeId)),
    [activeId, ordered],
  );
  const visible = React.useMemo(() => {
    if (activeDescendants.length === 0) return shown;
    const travelling = new Set(activeDescendants.map(record => record.id));

    return shown.filter(record => !travelling.has(record.id));
  }, [activeDescendants, shown]);

  const projectionFor = (
    target: null | number,
  ): ContainerDropProjection | null =>
    activeId !== null && target !== null
      ? projectContainerDrop({
          activeId,
          offsetLeft,
          overId: target,
          records: ordered,
          rules,
          visible,
        })
      : null;
  const projection = projectionFor(overId);

  const sensors = useSensors(
    useSensor(FinePointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 150, tolerance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: containerKeyboardCoordinates,
    }),
  );

  const describeDrop = (
    kind: "dropped" | "over",
    id: UniqueIdentifier,
    target: null | number,
  ): string => {
    const name = nameOf(id);
    const drop = projectionFor(target);
    if (!drop || drop.check.kind === "unchanged") {
      return t("dnd.unchanged", { name });
    }
    if (drop.check.kind === "invalid") {
      return t(`dnd.${kind}Invalid`, {
        name,
        reason: t(`errors.${drop.check.code}`),
      });
    }

    const values = {
      name,
      position: drop.position + 1,
      sorted: String(rules.mode === "alphabetical"),
    };

    return drop.parentId === null
      ? t(`dnd.${kind}Root`, values)
      : t(`dnd.${kind}Inside`, { ...values, parent: nameOf(drop.parentId) });
  };

  const announcements: Announcements = {
    onDragCancel: ({ active }) =>
      t("dnd.cancelled", { name: nameOf(active.id) }),
    onDragEnd: ({ active, over }) =>
      over
        ? describeDrop("dropped", active.id, Number(over.id))
        : t("dnd.cancelled", { name: nameOf(active.id) }),
    onDragOver: ({ active, over }) =>
      over ? describeDrop("over", active.id, Number(over.id)) : undefined,
    onDragStart: ({ active }) => t("dnd.started", { name: nameOf(active.id) }),
  };

  const reset = () => {
    setActiveId(null);
    setOverId(null);
    setOffsetLeft(0);
  };

  const onDragStart = ({ active }: DragStartEvent) => {
    setActiveId(Number(active.id));
    setOverId(Number(active.id));
    setOffsetLeft(0);
  };

  const onDragMove = ({ delta }: DragMoveEvent) => {
    setOffsetLeft(delta.x);
  };

  const onDragOver = ({ over }: DragOverEvent) => {
    setOverId(over ? Number(over.id) : null);
  };

  const onDragEnd = ({ over }: DragEndEvent) => {
    const dragged = activeId;
    const drop = over ? projectionFor(Number(over.id)) : null;
    reset();

    if (dragged === null || !drop) return;

    commitMove({
      id: dragged,
      parentId: drop.parentId,
      position: drop.position,
    });
  };

  const contextProps = {
    accessibility: {
      announcements,
      container: announcementContainer ?? undefined,
      screenReaderInstructions: { draggable: t("dnd.instructions") },
    },
    onDragCancel: reset,
    onDragEnd,
    onDragMove,
    onDragOver,
    onDragStart,
    sensors,
  } satisfies DndContextProps;

  return {
    activeDescendants,
    activeId,
    activeRecord: recordOf(activeId),
    contextProps,
    projection,
    visible,
  };
};
