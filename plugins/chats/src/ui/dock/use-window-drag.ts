import React from "react";

import { move } from "@/client/dock-store";

import { WINDOW_GAP, WINDOW_WIDTH } from "./fit-windows";

const STEP = WINDOW_WIDTH + WINDOW_GAP;
/** Less than this is a click that shook. */
const SLOP = 6;
const CONTROLS = "button,[role=button],input,textarea";

interface Drag {
  /** Where the pointer would be if the window had not changed places. */
  from: number;
  hasMoved: boolean;
  pointerId: number;
}

/**
 * Moves a window along the dock by its header. Only for a mouse or pen: on a
 * touch screen, and with a keyboard, the window's menu has the same moves.
 */
export const useWindowDrag = ({
  index,
  isEnabled,
  keys,
}: {
  /** The window's place in `keys`; 0 is nearest to the corner. */
  index: number;
  isEnabled: boolean;
  keys: readonly string[];
}): Pick<
  React.DOMAttributes<HTMLElement>,
  | "onClickCapture"
  | "onPointerCancel"
  | "onPointerDown"
  | "onPointerMove"
  | "onPointerUp"
> => {
  const drag = React.useRef<Drag | null>(null);
  const skipClick = React.useRef(false);

  const frameOf = (event: React.PointerEvent): HTMLElement | null =>
    event.currentTarget.closest<HTMLElement>("[data-chats-window]");

  const stop = (event: React.PointerEvent): void => {
    const current = drag.current;
    const frame = frameOf(event);
    drag.current = null;
    if (!current || !frame) return;
    skipClick.current = current.hasMoved;
    delete frame.dataset.dragging;
    const from = frame.style.translate;
    frame.style.translate = "";
    if (
      !current.hasMoved ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    frame.animate([{ translate: from }, { translate: "0px" }], {
      duration: 180,
      easing: "cubic-bezier(0.22, 1, 0.36, 1)",
    });
  };

  if (!isEnabled) return {};

  return {
    onClickCapture: event => {
      if (!skipClick.current) return;
      skipClick.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
    onPointerCancel: stop,
    onPointerDown: event => {
      skipClick.current = false;
      if (
        event.button !== 0 ||
        event.pointerType === "touch" ||
        (event.target as Element).closest(CONTROLS)
      ) {
        return;
      }
      drag.current = {
        from: event.clientX,
        hasMoved: false,
        pointerId: event.pointerId,
      };
    },
    onPointerMove: event => {
      const current = drag.current;
      const frame = frameOf(event);
      if (!current || !frame) return;
      let offset = event.clientX - current.from;
      if (!current.hasMoved) {
        if (Math.abs(offset) < SLOP) return;
        current.hasMoved = true;
        event.currentTarget.setPointerCapture(current.pointerId);
        frame.dataset.dragging = "true";
      }
      // Places count from the right edge, so moving left is a step up.
      const direction = offset < 0 ? 1 : -1;
      const next = keys[index + direction];
      if (Math.abs(offset) > STEP / 2 && next) {
        move(keys[index], direction);
        current.from -= direction * STEP;
        offset += direction * STEP;
      }
      // Past the last place it follows only a little.
      const isPastEnd = !keys[index + direction];
      frame.style.translate = `${isPastEnd ? offset / 6 : offset}px`;
    },
    onPointerUp: stop,
  };
};
