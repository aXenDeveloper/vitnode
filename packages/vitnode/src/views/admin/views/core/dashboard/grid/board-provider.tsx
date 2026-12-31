import { DndContext, DragOverlay } from "@dnd-kit/core";
import { restrictToWindowEdges } from "@dnd-kit/modifiers";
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
import { undoShortcutOf } from "@/lib/undo-shortcut";

import type { DashboardActions } from "../widgets/dashboard-actions";
import type {
  DashboardLayoutItem,
  DashboardWidgetCatalogEntry,
  DashboardWidgetOption,
  DashboardWidgetView,
} from "../widgets/types";
import type { LayoutSnapshot } from "./layout-flip";
import type { DashboardLayoutAction } from "./layout-reducer";

import { nextInstanceId } from "../widgets/instance-id";
import { DashboardBoardContext } from "./board-context";
import { initialHistory, updateHistory } from "./history";
import { playLayoutFlip, snapshotLayout } from "./layout-flip";
import { isLayoutDirty, withSavedSettings } from "./layout-reducer";
import { useBoardDrag } from "./use-board-drag";
import { useBoardWidgets, useRefreshedWidgets } from "./use-board-widgets";
import { WidgetFrameContent } from "./widget-card";
import { WidgetOptionCardBody } from "./widget-panel";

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
  const [arrivingId, setArrivingId] = React.useState<null | string>(null);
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
  const { refreshed, refreshWidget } = useRefreshedWidgets(actions, layout);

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
  }

  const { available, catalogById, placed } = useBoardWidgets({
    catalog,
    content,
    items,
    refreshed,
  });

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

  const itemIds = items.map(item => item.id);
  const addAt = (widget: DashboardWidgetOption, index?: number) => {
    const reserved = widget.allowMultiple ? managedIds : [];
    const instanceId = nextInstanceId(widget.id, [...itemIds, ...reserved]);

    dispatchAnimated({ type: "add", widget, index, reserved });
    setArrivingId(instanceId);
    revealWhenRendered(`[data-dashboard-widget="${CSS.escape(instanceId)}"]`);
  };

  const drag = useBoardDrag({
    addAt,
    catalogById,
    dispatch: dispatchAnimated,
    itemIds,
    placed,
  });
  const { activeId } = drag;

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
      // Nearly every render here comes from state that is part of the value.
      // react-doctor-disable-next-line react-doctor/jsx-no-constructed-context-values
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
        incoming: drag.incoming,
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
        id="vitnode-dashboard-board"
        modifiers={[restrictToWindowEdges]}
        {...drag.contextProps}
      >
        {children}

        <DragOverlay
          dropAnimation={
            reduceMotion || drag.addedFromPanel ? null : LIFTED_DROP_ANIMATION
          }
        >
          <DraggedWidget
            option={drag.activePanelWidget}
            view={drag.activeView}
          />
        </DragOverlay>
      </DndContext>
    </DashboardBoardContext.Provider>
  );
};
