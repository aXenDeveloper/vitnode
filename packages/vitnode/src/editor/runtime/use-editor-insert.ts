import { createAreaInstance } from "@vitnode/api/blocks/area";
import { useCallback, useState } from "react";

import type {
  EditorInsertAreaRequest,
  EditorInsertRequest,
  EditorInsertTarget,
  VisualEditorContextValue,
} from "../context";
import type { EditorContainerRef, VisualEditorState } from "../state/types";

import { isBlockAllowed } from "../../blocks/registry";
import { createBlockInstanceFor } from "../instance/defaults";
import { refusesRootNode } from "../state/bounds";
import { zoneRegistry } from "../state/capabilities";
import { containerAcceptsBlock, containerNodes } from "../state/reducer";
import { revealArrivedNode } from "../zones/reveal-arrival";

/** Where the next block goes, and adding blocks and areas to the draft. */
export const useEditorInsert = (
  state: VisualEditorState,
  dispatch: VisualEditorContextValue["dispatch"],
) => {
  const [insertTarget, setInsertTarget] = useState<EditorInsertTarget | null>(
    null,
  );
  const [arrivingNodeId, setArrivingNodeId] = useState<null | string>(null);

  const arrive = useCallback((nodeId: string) => {
    setArrivingNodeId(nodeId);
    revealArrivedNode(nodeId);
  }, []);

  if (
    insertTarget !== null &&
    (!(insertTarget.zoneId in state.zones) ||
      containerNodes(state, insertTarget) === null ||
      !containerAcceptsBlock(state, insertTarget))
  ) {
    setInsertTarget(null);
  }

  const zoneAccepts = useCallback(
    (candidate: string, type: string): boolean => {
      const zone = state.zones[candidate];
      if (!zone) return false;
      if (!containerAcceptsBlock(state, { areaId: null, zoneId: candidate })) {
        return false;
      }

      if (!zoneRegistry(zone)?.has(type)) return false;

      return (
        zone.allowedBlocks === undefined ||
        isBlockAllowed(zone.allowedBlocks, type)
      );
    },
    [state],
  );

  const canInsertBlock = useCallback(
    (type: string): boolean =>
      insertTarget === null
        ? state.order.some(candidate => zoneAccepts(candidate, type))
        : zoneAccepts(insertTarget.zoneId, type) &&
          containerAcceptsBlock(state, insertTarget),
    [insertTarget, state, zoneAccepts],
  );

  const insertBlock = useCallback(
    (request: EditorInsertRequest) => {
      const accepts = (candidate: string): boolean =>
        zoneAccepts(candidate, request.type);

      const zoneId =
        request.zoneId ?? insertTarget?.zoneId ?? state.order.find(accepts);
      if (zoneId === undefined || !accepts(zoneId)) return;

      const entry = zoneRegistry(state.zones[zoneId])?.get(request.type);
      if (!entry) return;

      const pending = insertTarget?.zoneId === zoneId ? insertTarget : null;
      const areaId =
        request.areaId === undefined
          ? (pending?.areaId ?? null)
          : request.areaId;
      const container: EditorContainerRef = { areaId, zoneId };
      const nodes = containerNodes(state, container);
      if (nodes === null || !containerAcceptsBlock(state, container)) return;

      const instance = createBlockInstanceFor(entry);

      dispatch({
        container,
        index: request.index ?? pending?.index ?? nodes.length,
        instance,
        type: "insert",
      });
      dispatch({
        ref: { areaId, kind: "block", nodeId: instance.id, zoneId },
        type: "select",
      });
      arrive(instance.id);
      setInsertTarget(null);
    },
    [arrive, dispatch, insertTarget, state, zoneAccepts],
  );

  const insertArea = useCallback(
    (request: EditorInsertAreaRequest = {}) => {
      const zoneId = request.zoneId ?? insertTarget?.zoneId ?? state.order[0];
      const zone = zoneId === undefined ? undefined : state.zones[zoneId];
      if (zoneId === undefined || !zone) return;

      const pending = insertTarget?.zoneId === zoneId ? insertTarget : null;
      if (pending !== null && pending.areaId !== null) return;
      if (refusesRootNode(zone)) return;

      const area = createAreaInstance();

      dispatch({
        area,
        index: request.index ?? pending?.index ?? zone.nodes.length,
        type: "insert-area",
        zoneId,
      });
      dispatch({
        ref: { areaId: null, kind: "area", nodeId: area.id, zoneId },
        type: "select",
      });
      arrive(area.id);
      setInsertTarget(null);
    },
    [arrive, dispatch, insertTarget, state.order, state.zones],
  );

  return {
    arrivingNodeId,
    canInsertBlock,
    insertArea,
    insertBlock,
    insertTarget,
    setInsertTarget,
  };
};
