import { useCallback, useLayoutEffect, useRef } from "react";

import type {
  LayoutFlipTarget,
  LayoutSnapshot,
} from "../../lib/dnd/layout-flip";

import { playLayoutFlip, snapshotLayout } from "../../lib/dnd/layout-flip";

const EDITOR_NODES: LayoutFlipTarget = {
  keyOf: node =>
    node.dataset.blockId === undefined
      ? node.dataset.areaId === undefined
        ? undefined
        : `area:${node.dataset.areaId}`
      : `block:${node.dataset.blockId}`,
  selector: "[data-block-id], [data-area-id]",
};

/**
 * Returns a function that captures where every block and area is. The next
 * commit moves each from there to its new place.
 */
export const useLayoutCapture = (reduceMotion: boolean | null) => {
  const flipFromRef = useRef<LayoutSnapshot | null>(null);

  const captureLayout = useCallback(() => {
    if (reduceMotion) return;
    flipFromRef.current ??= snapshotLayout(document.body, EDITOR_NODES);
  }, [reduceMotion]);

  useLayoutEffect(() => {
    playLayoutFlip(document.body, flipFromRef.current, EDITOR_NODES);
    flipFromRef.current = null;
  });

  return captureLayout;
};
