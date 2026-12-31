import type { Active, Over } from "@dnd-kit/core";
import type { RefObject } from "react";

import { isBlockAreaInstance } from "@vitnode/api/blocks/area";
import { useCallback } from "react";

import type { EditorContainerRef, VisualEditorState } from "../state/types";
import type {
  DropPlacement,
  EditorDragSource,
  EditorDropAxis,
  EditorDropEdge,
  EditorDropRejection,
  ResolvedDrop,
} from "./resolve-drop";

import { dropCapacity } from "../state/bounds";
import { targetCapabilities } from "../state/capabilities";
import { containerNodes, sameContainerRef } from "../state/reducer";
import {
  decideDrop,
  dropEdgeFor,
  dropPlacement,
  isCatalogSource,
  isContainerDroppableId,
  readDragSource,
  readDropTarget,
} from "./resolve-drop";

interface EditorDragPlan {
  container: EditorContainerRef | null;
  placement: DropPlacement | null;
  rejection: EditorDropRejection | null;
  resolved: null | ResolvedDrop;
  source: EditorDragSource;
}

export type PlanDrop = (
  active: Active,
  over: null | Over,
) => EditorDragPlan | null;

/** Works out where a drag would land, from the pointer's last position. */
export const useDropPlanner = (
  state: VisualEditorState,
  pointerRef: RefObject<null | { x: number; y: number }>,
): PlanDrop =>
  useCallback(
    (active: Active, over: null | Over): EditorDragPlan | null => {
      const source = readDragSource(active.data.current);
      if (!source) return null;

      const outside: EditorDragPlan = {
        container: null,
        placement: null,
        rejection: null,
        resolved: null,
        source,
      };
      if (!over) return outside;

      const axisOf = (container: EditorContainerRef): EditorDropAxis => {
        if (container.areaId === null) return "vertical";

        const area = containerNodes(state, {
          areaId: null,
          zoneId: container.zoneId,
        })?.find(node => node.id === container.areaId);

        return area && isBlockAreaInstance(area) && area.layout.columns > 1
          ? "horizontal"
          : "vertical";
      };

      const unplaced = readDropTarget(over.data.current, null);
      const axis = unplaced === null ? "vertical" : axisOf(unplaced.container);

      const edgeFor = (): EditorDropEdge | null => {
        const pointer = pointerRef.current;

        if (pointer === null) return null;
        if (isContainerDroppableId(String(over.id))) return null;
        if (
          unplaced !== null &&
          !isCatalogSource(source) &&
          sameContainerRef(source.container, unplaced.container)
        ) {
          return null;
        }

        return dropEdgeFor({
          axis,
          pointerX: pointer.x,
          pointerY: pointer.y,
          rect: over.rect,
          rtl: document.dir === "rtl",
        });
      };

      const target = readDropTarget(over.data.current, edgeFor());
      const nodes =
        target === null ? null : containerNodes(state, target.container);
      if (!target || !nodes) return outside;

      const { rejection, resolved } = decideDrop({
        capabilities: targetCapabilities(state, target.container),
        capacity: dropCapacity(state, {
          from: isCatalogSource(source) ? null : source.container.zoneId,
          to: target.container.zoneId,
        }),
        source,
        target,
        targetNodeCount: nodes.length,
      });

      return {
        container: target.container,
        placement:
          resolved === null
            ? null
            : dropPlacement({
                axis,
                container: target.container,
                nodeIds: nodes.map(node => node.id),
                overNodeId: target.nodeId,
                resolved,
              }),
        rejection,
        resolved,
        source,
      };
    },
    [pointerRef, state],
  );
