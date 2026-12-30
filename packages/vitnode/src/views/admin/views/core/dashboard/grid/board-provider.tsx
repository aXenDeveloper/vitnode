import type {
  Active,
  Announcements,
  CollisionDetection,
  DragEndEvent,
  DragOverEvent,
  DragStartEvent,
} from "@dnd-kit/core";

import {
  closestCenter,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { restrictToWindowEdges } from "@dnd-kit/modifiers";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { cn } from "cn";
import { useReducedMotion } from "motion/react";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { Card } from "@/components/ui/card";
import { WIDGET_OPTION_CLASS } from "@/components/widget-picker";
import { DragLift } from "@/lib/dnd/drag-lift";
import {
  DRAG_OVERLAY_LIFT_CLASS,
  LIFTED_DROP_ANIMATION,
} from "@/lib/dnd/drag-motion";
import { revealWhenRendered } from "@/lib/dnd/reveal";
import { FinePointerSensor } from "@/lib/dnd/sensors";
import { undoShortcutOf } from "@/lib/undo-shortcut";

import type { DashboardActions } from "../widgets/dashboard-actions";
import type {
  DashboardLayoutItem,
  DashboardWidgetCatalogEntry,
  DashboardWidgetOption,
  DashboardWidgetView,
} from "../widgets/types";
import type { DashboardIncomingWidget } from "./board-context";
import type { LayoutSnapshot } from "./layout-flip";
import type { DashboardLayoutAction } from "./layout-reducer";

import { nextInstanceId, widgetIdOf } from "../widgets/instance-id";
import { DashboardBoardContext } from "./board-context";
import { DROP_END_ID } from "./drop-placeholder";
import { initialHistory, updateHistory } from "./history";
import { nextIncomingIndex, pointsAtBoard } from "./incoming";
import { playLayoutFlip, snapshotLayout } from "./layout-flip";
import { isLayoutDirty, withSavedSettings } from "./layout-reducer";
import { panelWidgetId } from "./panel-drag-id";
import { WidgetFrameContent } from "./widget-card";
import { WidgetOptionCardBody } from "./widget-panel";

const RefreshedWidgetContent = ({
  content,
}: {
  content: Promise<React.ReactNode>;
}): React.ReactNode => React.use(content);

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

/** What follows the pointer: a card of the board, or a row of the panel. */
const DraggedWidget = ({
  option,
  view,
}: {
  option: DashboardWidgetOption | undefined;
  view: DashboardWidgetView | undefined;
}) => {
  if (view) {
    return (
      <DragLift>
        <Card
          className={cn("ring-primary/40 size-full", DRAG_OVERLAY_LIFT_CLASS)}
        >
          <WidgetFrameContent isEditing widget={view} />
        </Card>
      </DragLift>
    );
  }
  if (!option) return null;

  return (
    <DragLift>
      <div
        className={cn(
          WIDGET_OPTION_CLASS,
          "ring-border size-full rounded-lg ring-1",
          DRAG_OVERLAY_LIFT_CLASS,
        )}
      >
        <WidgetOptionCardBody widget={option} />
      </div>
    </DragLift>
  );
};

interface DashboardBoardProviderProps {
  actions: DashboardActions;
  catalog: DashboardWidgetCatalogEntry[];
  children: React.ReactNode;
  content: Record<string, React.ReactNode>;
  layout: DashboardLayoutItem[];
  defaults: DashboardLayoutItem[];
  managedIds: string[];
}

export const DashboardBoardProvider = ({
  actions,
  catalog,
  children,
  content,
  layout,
  defaults,
  managedIds,
}: DashboardBoardProviderProps) => {
  const t = useTranslations("admin.dashboard.widgets");
  const reduceMotion = useReducedMotion();

  const [isEditing, setIsEditing] = React.useState(false);
  const [selectedId, setSelectedId] = React.useState<null | string>(null);
  const [activeId, setActiveId] = React.useState<null | string>(null);
  const [incoming, setIncoming] =
    React.useState<DashboardIncomingWidget | null>(null);
  const [arrivingId, setArrivingId] = React.useState<null | string>(null);
  const [addedFromPanel, setAddedFromPanel] = React.useState(false);
  const [isPending, startTransition] = React.useTransition();
  const [history, dispatch] = React.useReducer(
    updateHistory,
    layout,
    initialHistory,
  );
  const items = history.present;
  const [preview, setPreview] = React.useState<
    "edit" | "desktop" | "tablet" | "phone"
  >("edit");
  const [refreshed, setRefreshed] = React.useState<
    Record<string, { content: Promise<React.ReactNode>; revision: number }>
  >({});

  const [syncedLayout, setSyncedLayout] = React.useState(layout);
  if (syncedLayout !== layout) {
    setSyncedLayout(layout);
    dispatch({
      type:
        isEditing && !isPending && !isLayoutDirty(syncedLayout, layout)
          ? "sync"
          : "reset",
      state:
        isEditing && isLayoutDirty(items, syncedLayout) && !isPending
          ? withSavedSettings(items, layout)
          : layout,
    });
    setRefreshed({});
  }

  const catalogById = React.useMemo(
    () => new Map(catalog.map(widget => [widget.id, widget])),
    [catalog],
  );

  const placed = React.useMemo(
    () =>
      items.flatMap<DashboardWidgetView>(item => {
        const widget = catalogById.get(widgetIdOf(item.id));
        if (!widget) return [];

        const refresh = refreshed[item.id];

        return [
          {
            ...widget,
            instanceId: item.id,
            columns: item.columns,
            locked: !!item.locked,
            span: item.span,
            rows: item.rows,
            contentKey: refresh
              ? `refresh:${refresh.revision}`
              : JSON.stringify(item.settings ?? {}),

            content: refresh ? (
              <RefreshedWidgetContent content={refresh.content} />
            ) : (
              (content[item.id] ?? (
                <widget.component
                  settings={item.settings ?? {}}
                  widgetId={item.id}
                />
              ))
            ),
          },
        ];
      }),
    [items, catalogById, content, refreshed],
  );

  const available = React.useMemo<DashboardWidgetOption[]>(() => {
    const used = new Set(items.map(item => widgetIdOf(item.id)));

    return catalog
      .filter(widget => !!widget.allowMultiple || !used.has(widget.id))
      .map(widget => ({
        id: widget.id,
        title: widget.title,
        desc: widget.desc,
        icon: widget.icon,
        category: widget.category,
        allowMultiple: widget.allowMultiple,
        minSpan: widget.minSpan,
        defaultSpan: widget.defaultSpan,
        defaultRows: widget.defaultRows,
      }));
  }, [catalog, items]);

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

  const gridRef = React.useRef<HTMLDivElement>(null);
  const flipFromRef = React.useRef<LayoutSnapshot | null>(null);

  const dispatchAnimated = React.useCallback(
    (action: DashboardLayoutAction) => {
      flipFromRef.current = reduceMotion
        ? null
        : snapshotLayout(gridRef.current);
      dispatch(action);
    },
    [reduceMotion],
  );

  React.useLayoutEffect(() => {
    playLayoutFlip(gridRef.current, flipFromRef.current);
    flipFromRef.current = null;
  }, [items]);

  React.useEffect(() => {
    if (!isEditing || isPending || activeId || preview !== "edit") return;
    const handle = (event: KeyboardEvent) => {
      const type = undoShortcutOf(event);
      if (type === null) return;
      event.preventDefault();
      dispatch({ type });
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [isEditing, isPending, activeId, preview]);
  const itemIds = items.map(item => item.id);
  const selected =
    placed.find(widget => widget.instanceId === selectedId) ?? null;
  if (selectedId !== null && selected === null) setSelectedId(null);

  const select = React.useCallback((instanceId: null | string) => {
    setSelectedId(instanceId);
    if (instanceId !== null) revealWhenRendered("[data-dashboard-properties]");
  }, []);

  const setEditing = (editing: boolean) => {
    setIsEditing(editing);
    if (!editing) {
      setSelectedId(null);
      setPreview("edit");
    }
  };
  const activeView = placed.find(widget => widget.instanceId === activeId);
  const activePanelWidget = activeId
    ? catalogById.get(panelWidgetId(activeId) ?? "")
    : undefined;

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

  const addAt = (widget: DashboardWidgetOption, index?: number) => {
    const reserved = widget.allowMultiple ? managedIds : [];
    const instanceId = nextInstanceId(widget.id, [...itemIds, ...reserved]);

    dispatchAnimated({ type: "add", widget, index, reserved });
    setArrivingId(instanceId);
    revealWhenRendered(`[data-dashboard-widget="${CSS.escape(instanceId)}"]`);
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

    dispatchAnimated({ type: "move", index: from, toIndex: to });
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

  const refreshWidget = React.useCallback(
    (instanceId: string) => {
      const content = actions
        .loadWidgetContent(instanceId)
        .catch((error: unknown) => {
          // oxlint-disable-next-line no-console
          console.error("[dashboard] a widget could not be refreshed", error);

          return (
            <p className="text-destructive text-sm" role="alert">
              {t("refresh_error")}
            </p>
          );
        });

      setRefreshed(current => ({
        ...current,
        [instanceId]: {
          content,
          revision: (current[instanceId]?.revision ?? 0) + 1,
        },
      }));
    },
    [actions, t],
  );

  const onCancel = () => {
    dispatchAnimated({ type: "reset", state: layout });
    setEditing(false);
  };

  const onSave = () => {
    startTransition(async () => {
      const res = await actions.saveLayout({
        managed: managedIds,
        widgets: items,
      });

      if (res?.error) {
        toast.error(t("error_title"), { description: t("error_desc") });

        return;
      }

      setEditing(false);
    });
  };

  return (
    <DashboardBoardContext.Provider
      value={{
        actions,
        items,
        preview,
        setPreview,
        catalog,
        canUndo: history.past.length > 0,
        canRedo: history.future.length > 0,
        duplicate: id => {
          if (placed.find(item => item.instanceId === id)?.allowMultiple)
            dispatchAnimated({ type: "duplicate", id, reserved: managedIds });
        },
        restoreDefaults: () =>
          dispatchAnimated({ type: "arrange", state: defaults }),
        addWidget: widget => {
          addAt(widget);
        },
        arrivingId,
        available,
        dispatch: dispatchAnimated,
        gridRef,
        incoming,
        isDirty: isLayoutDirty(items, layout),
        isEditing,
        isPending,
        onCancel,
        onSave,
        placed,
        refreshWidget,
        select,
        selected,
        setIsEditing: setEditing,
      }}
    >
      <DndContext
        accessibility={{
          announcements,
          screenReaderInstructions: { draggable: t("dnd.instructions") },
        }}
        collisionDetection={boardCollision}
        id="vitnode-dashboard-board"
        modifiers={[restrictToWindowEdges]}
        onDragCancel={onDragCancel}
        onDragEnd={onDragEnd}
        onDragOver={onDragOver}
        onDragStart={onDragStart}
        sensors={sensors}
      >
        {children}

        <DragOverlay
          dropAnimation={
            reduceMotion || addedFromPanel ? null : LIFTED_DROP_ANIMATION
          }
        >
          <DraggedWidget option={activePanelWidget} view={activeView} />
        </DragOverlay>
      </DndContext>
    </DashboardBoardContext.Provider>
  );
};
