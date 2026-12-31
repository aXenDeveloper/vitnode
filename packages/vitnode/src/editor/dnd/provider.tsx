import type {
  CollisionDetection,
  DragEndEvent,
  DragMoveEvent,
  DragOverEvent,
  DragStartEvent,
} from "@dnd-kit/core";
import type { ReactElement, ReactNode } from "react";

import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  pointerWithin,
  rectIntersection,
  TouchSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { restrictToWindowEdges } from "@dnd-kit/modifiers";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { useReducedMotion } from "motion/react";
import { useCallback, useMemo, useRef, useState } from "react";

import type { EditorDndContextValue } from "./context";
import type { EditorDragSource, EditorDropIndicator } from "./resolve-drop";

import { LIFTED_DROP_ANIMATION } from "../../lib/dnd/drag-motion";
import { FinePointerSensor } from "../../lib/dnd/sensors";
import { useVisualEditor } from "../context";
import { sameContainerRef } from "../state/reducer";
import { EditorDndContext } from "./context";
import { DragPreview, dragPreviewLabel, useDragPreview } from "./drag-preview";
import { dropSlotFor, sameSlot } from "./drop-slot";
import {
  isCatalogSource,
  preferInnerCollisions,
  readDragSource,
} from "./resolve-drop";
import { useDndAccessibility } from "./use-dnd-accessibility";
import { useDropPlanner } from "./use-drop-planner";
import { useLayoutCapture } from "./use-layout-capture";

const PICK_UP_WITH_SPACE = {
  cancel: ["Escape"],
  end: ["Space", "Enter"],
  start: ["Space"],
};

const sameIndicator = (
  left: EditorDropIndicator | null,
  right: EditorDropIndicator | null,
): boolean =>
  left === right ||
  (left !== null &&
    right !== null &&
    left.nodeId === right.nodeId &&
    left.edge === right.edge &&
    sameContainerRef(left, right));

export const EditorDndProvider = ({
  children,
}: {
  children: ReactNode;
}): ReactElement => {
  const { dispatch, insertArea, insertBlock, state } = useVisualEditor();
  const [dragging, setDragging] = useState<EditorDragSource | null>(null);
  const [dropIndicator, setDropIndicator] =
    useState<EditorDropIndicator | null>(null);
  const pointerRef = useRef<null | { x: number; y: number }>(null);
  const reduceMotion = useReducedMotion();
  const [dragHeight, setDragHeight] = useState(0);
  const [skipDropAnimation, setSkipDropAnimation] = useState(false);
  const dropSlot = dropSlotFor(dragging, dropIndicator);

  const captureLayout = useLayoutCapture(reduceMotion);

  const snapshotForSlot = (next: EditorDropIndicator | null) => {
    if (!sameSlot(dropSlot, next)) captureLayout();
  };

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

  const collisionDetection = useCallback<CollisionDetection>(args => {
    pointerRef.current = args.pointerCoordinates ?? null;

    const pointer = pointerWithin(args);

    return preferInnerCollisions(
      pointer.length > 0 ? pointer : rectIntersection(args),
      readDragSource(args.active.data.current),
    );
  }, []);

  const overlay = useDragPreview(dragging, state);

  const showsOwnSpot =
    dragging !== null &&
    !isCatalogSource(dragging) &&
    dropIndicator !== null &&
    sameContainerRef(dragging.container, dropIndicator);

  const slotLabel = useMemo(
    () => (overlay === null ? null : dragPreviewLabel(overlay)),
    [overlay],
  );

  const dnd = useMemo<EditorDndContextValue>(
    () => ({
      captureLayout,
      dragging,
      dragHeight,
      dropIndicator: dropSlot !== null || showsOwnSpot ? null : dropIndicator,
      dropSlot,
      slotLabel,
    }),
    [
      captureLayout,
      dragging,
      dragHeight,
      dropIndicator,
      dropSlot,
      showsOwnSpot,
      slotLabel,
    ],
  );

  const planDrop = useDropPlanner(state, pointerRef);
  const accessibility = useDndAccessibility(state, planDrop);

  const reset = () => {
    setDragging(null);
    setDropIndicator(null);
    pointerRef.current = null;
  };

  const showIndicator = ({ active, over }: DragMoveEvent | DragOverEvent) => {
    const next = planDrop(active, over)?.placement?.indicator ?? null;
    snapshotForSlot(dropSlotFor(dragging, next));
    const height = active.rect.current.initial?.height ?? 0;
    if (height !== dragHeight) setDragHeight(height);

    setDropIndicator(current =>
      sameIndicator(current, next) ? current : next,
    );
  };

  const onDragStart = ({ active }: DragStartEvent) => {
    setDragging(readDragSource(active.data.current));
    setDragHeight(active.rect.current.initial?.height ?? 0);
    setSkipDropAnimation(false);
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    const plan = planDrop(active, over);
    const resolved = plan?.resolved ?? null;

    setSkipDropAnimation(
      resolved !== null && plan !== null && isCatalogSource(plan.source),
    );
    snapshotForSlot(null);
    reset();
    if (!resolved) return;

    if (resolved.kind === "insert-area") {
      insertArea({ index: resolved.toIndex, zoneId: resolved.to.zoneId });

      return;
    }

    if (resolved.kind === "insert") {
      insertBlock({
        areaId: resolved.to.areaId,
        index: resolved.toIndex,
        type: resolved.type,
        zoneId: resolved.to.zoneId,
      });

      return;
    }

    dispatch({
      from: resolved.from,
      nodeId: resolved.nodeId,
      to: resolved.to,
      toIndex: resolved.toIndex,
      type: "move",
    });
  };

  return (
    <EditorDndContext.Provider value={dnd}>
      <DndContext
        accessibility={accessibility}
        collisionDetection={collisionDetection}
        id="vitnode-visual-editor"
        modifiers={[restrictToWindowEdges]}
        onDragCancel={reset}
        onDragEnd={onDragEnd}
        onDragMove={showIndicator}
        onDragOver={showIndicator}
        onDragStart={onDragStart}
        sensors={sensors}
      >
        {children}

        <DragOverlay
          dropAnimation={
            reduceMotion || skipDropAnimation ? null : LIFTED_DROP_ANIMATION
          }
        >
          {overlay === null ? null : (
            <DragPreview icon={slotLabel?.icon} preview={overlay} />
          )}
        </DragOverlay>
      </DndContext>
    </EditorDndContext.Provider>
  );
};
