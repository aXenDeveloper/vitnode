import { useReducedMotion } from "motion/react";
import React from "react";

import type { LayoutFlipTarget, LayoutSnapshot } from "@/lib/dnd/layout-flip";

import { playLayoutFlip, snapshotLayout } from "@/lib/dnd/layout-flip";

const CARDS: LayoutFlipTarget = {
  flat: true,
  keyOf: node => node.dataset.reportCard,
  selector: "[data-report-card]",
};

/**
 * Slides the cards from where they were to where the next render puts them.
 * Call `prepareFlip` before the state change that moves them.
 */
export const useBoardFlip = (
  boardRef: React.RefObject<HTMLDivElement | null>,
) => {
  const reduceMotion = useReducedMotion();
  const flipFromRef = React.useRef<LayoutSnapshot | null>(null);

  React.useLayoutEffect(() => {
    playLayoutFlip(boardRef.current, flipFromRef.current, CARDS);
    flipFromRef.current = null;
  });

  return () => {
    if (reduceMotion) return;
    flipFromRef.current ??= snapshotLayout(boardRef.current, CARDS);
  };
};
