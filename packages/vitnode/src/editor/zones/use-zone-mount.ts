import { useEffect, useMemo } from "react";

import type { ContentZoneMount } from "../../blocks/edit-context";
import type { EditorZoneMount } from "../state/types";

import { useVisualEditorActions } from "../context";
import { classifyZoneEntries } from "./classify";

/** Registers the page's zone with the editor for as long as it is mounted. */
export const useZoneMount = (mount: ContentZoneMount): EditorZoneMount => {
  const { dispatch } = useVisualEditorActions();
  const { id } = mount;

  const incoming = useMemo((): EditorZoneMount => {
    const { invalid, nodes } = classifyZoneEntries(mount.blocks);

    return {
      allowedBlocks: mount.allowedBlocks,
      id: mount.id,
      invalid,
      max: mount.max,
      min: mount.min,
      nodes,
      registry: mount.registry,
    };
  }, [
    mount.allowedBlocks,
    mount.blocks,
    mount.id,
    mount.max,
    mount.min,
    mount.registry,
  ]);

  useEffect(() => {
    dispatch({ type: "mount", zone: incoming });
  }, [dispatch, incoming]);

  useEffect(
    () => () => {
      dispatch({ type: "unmount", zoneId: id });
    },
    [dispatch, id],
  );

  return incoming;
};
