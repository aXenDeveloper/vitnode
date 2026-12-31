import type {
  Active,
  Announcements,
  CollisionDetection,
  DndContextProps,
  DragEndEvent,
  DragOverEvent,
  DragStartEvent,
} from "@dnd-kit/core";

import {
  closestCenter,
  KeyboardSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import React from "react";
import { useTranslations } from "use-intl";

import { FinePointerSensor } from "@/lib/dnd/sensors";

import type {
  DashboardWidgetCatalogEntry,
  DashboardWidgetOption,
  DashboardWidgetView,
} from "../widgets/types";
import type { DashboardIncomingWidget } from "./board-context";
import type { DashboardLayoutAction } from "./layout-reducer";

import { widgetIdOf } from "../widgets/instance-id";
import { DROP_END_ID } from "./drop-placeholder";
import { nextIncomingIndex, pointsAtBoard } from "./incoming";
import { panelWidgetId } from "./panel-drag-id";

const panelWidgetOf = (active: Active): DashboardWidgetOption | undefined =>
  active.data.current?.fromPanel === true
    ? (active.data.current.widget as DashboardWidgetOption | undefined)
    : undefined;

const PICK_UP_WITH_SPACE = {
  cancel: ["Escape"],
  end: ["Space", "Enter"],
  start: ["Space"],
};

const boardCollision: CollisionDetection = args => {
  const pointer = args.pointerCoordinates;

  if (!panelWidgetOf(args.active) || pointer === null) {
    return closestCenter(args);
  }

  return pointsAtBoard({ pointer, targets: [...args.droppableRects.values()] })
    ? closestCenter(args)
    : [];
};

/**
 * Dragging a card around the board or a widget in from the panel, and what is
 * said about it.
 */
export const useBoardDrag = ({
  addAt,
  catalogById,
  dispatch,
  itemIds,
  placed,
}: {
  addAt: (widget: DashboardWidgetOption, index?: number) => void;
  catalogById: ReadonlyMap<string, DashboardWidgetCatalogEntry>;
  dispatch: (action: DashboardLayoutAction) => void;
  itemIds: string[];
  placed: DashboardWidgetView[];
}) => {
  const t = useTranslations("admin.dashboard.widgets");
  const [activeId, setActiveId] = React.useState<null | string>(null);
  const [incoming, setIncoming] =
    React.useState<DashboardIncomingWidget | null>(null);
  const [addedFromPanel, setAddedFromPanel] = React.useState(false);

  const sensors = useSensors(
    useSensor(FinePointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 200, tolerance: 8 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: PICK_UP_WITH_SPACE,
    }),
  );

  const titleOf = (id: string): string =>
    placed.find(widget => widget.instanceId === id)?.title ??
    catalogById.get(panelWidgetId(id) ?? widgetIdOf(id))?.title ??
    id;

  const landingOf = (
    active: Active,
    overId: null | string,
  ): null | { position: number; total: number } => {
    if (panelWidgetOf(active)) {
      const index = nextIncomingIndex({
        current: incoming?.index ?? null,
        endId: DROP_END_ID,
        itemIds,
        overId,
      });

      return index === null
        ? null
        : { position: index + 1, total: itemIds.length + 1 };
    }

    const to =
      overId === DROP_END_ID
        ? itemIds.length - 1
        : overId === null
          ? -1
          : itemIds.indexOf(overId);

    return to === -1 ? null : { position: to + 1, total: itemIds.length };
  };

  const onDragStart = ({ active }: DragStartEvent) => {
    setActiveId(String(active.id));
    setAddedFromPanel(false);
  };

  const onDragOver = ({ active, over }: DragOverEvent) => {
    const widget = panelWidgetOf(active);
    if (!widget) return;

    setIncoming(current => {
      const index = nextIncomingIndex({
        current: current?.index ?? null,
        endId: DROP_END_ID,
        itemIds,
        overId: over ? String(over.id) : null,
      });

      if (index === null) return null;
      if (current?.index === index) return current;

      return { index, widget };
    });
  };

  const onDragCancel = () => {
    setActiveId(null);
    setIncoming(null);
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    setActiveId(null);
    setIncoming(null);

    const overId = over ? String(over.id) : null;
    const widget = panelWidgetOf(active);

    if (widget) {
      const index = nextIncomingIndex({
        current: incoming?.index ?? null,
        endId: DROP_END_ID,
        itemIds,
        overId,
      });
      if (index === null) return;

      setAddedFromPanel(true);
      addAt(widget, index);

      return;
    }

    if (overId === null) return;

    const from = itemIds.indexOf(String(active.id));
    if (from === -1) return;

    const to =
      overId === DROP_END_ID ? itemIds.length - 1 : itemIds.indexOf(overId);
    if (to === -1) return;

    dispatch({ type: "move", index: from, toIndex: to });
  };

  const announcements: Announcements = {
    onDragCancel: ({ active }) =>
      t("dnd.cancelled", { title: titleOf(String(active.id)) }),
    onDragEnd: ({ active, over }) => {
      const title = titleOf(String(active.id));
      const landing = landingOf(active, over ? String(over.id) : null);

      if (landing === null) return t("dnd.not_dropped", { title });

      return t(panelWidgetOf(active) ? "dnd.added" : "dnd.moved", {
        title,
        ...landing,
      });
    },
    onDragOver: ({ active, over }) => {
      const landing = landingOf(active, over ? String(over.id) : null);

      return landing === null
        ? undefined
        : t("dnd.over", { title: titleOf(String(active.id)), ...landing });
    },
    onDragStart: ({ active }) =>
      t("dnd.picked_up", { title: titleOf(String(active.id)) }),
  };

  const contextProps = {
    accessibility: {
      announcements,
      screenReaderInstructions: { draggable: t("dnd.instructions") },
    },
    collisionDetection: boardCollision,
    onDragCancel,
    onDragEnd,
    onDragOver,
    onDragStart,
    sensors,
  } satisfies DndContextProps;

  return {
    activeId,
    activePanelWidget: activeId
      ? catalogById.get(panelWidgetId(activeId) ?? "")
      : undefined,
    activeView: placed.find(widget => widget.instanceId === activeId),
    addedFromPanel,
    contextProps,
    incoming,
  };
};
