import { animate } from "motion/react";
import React from "react";

import type { SlideZoom } from "./use-slide-zoom";

import { ZOOMED } from "./use-slide-zoom";
import {
  clampZoomState,
  dragBackdropOpacity,
  MAX_ZOOM,
  MIN_ZOOM,
  panBounds,
  type Point,
  rubberBand,
  shouldDismissZoom,
  type Size,
  zoomAround,
  type ZoomState,
} from "./utils";

type GestureMode = "dismiss" | "idle" | "pan" | "pending" | "pinch" | "swipe";

interface GestureState {
  lastTap: null | (Point & { time: number });
  mode: GestureMode;
  origin: ZoomState;
  pinch: null | { distance: number; mid: Point; origin: ZoomState };
  pointers: Map<number, Point>;
  start: Point;
}

/** Movement before a press counts as a drag rather than a tap. */
const TAP_SLOP = 6;
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_DISTANCE = 30;

/** A released drag returning to the middle may overshoot a touch. */
const SPRING_BACK = {
  bounce: 0.15,
  type: "spring",
  visualDuration: 0.35,
} as const;
/** A flicked, zoomed picture glides and stops at its edges. */
const GLIDE = {
  bounceDamping: 40,
  bounceStiffness: 400,
  power: 0.6,
  restDelta: 0.5,
  timeConstant: 300,
  type: "inertia",
} as const;

const midpoint = (a: Point, b: Point): Point => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Scale past the limits follows the fingers at a fraction of the pace. */
const softScale = (scale: number) => {
  if (scale < MIN_ZOOM) return MIN_ZOOM - (MIN_ZOOM - scale) * 0.4;
  if (scale > MAX_ZOOM) return MAX_ZOOM + (scale - MAX_ZOOM) * 0.25;

  return scale;
};

/**
 * A tap on an unzoomed picture closes once no second tap (a zoom) follows.
 */
export const useTapClose = () => {
  const closeTimerRef = React.useRef<null | number>(null);
  const cancel = () => {
    if (closeTimerRef.current === null) return;
    window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = null;
  };

  React.useEffect(() => cancel, []);

  return {
    cancel,
    schedule: (close: () => void) => {
      closeTimerRef.current = window.setTimeout(() => {
        closeTimerRef.current = null;
        close();
      }, DOUBLE_TAP_MS);
    },
  };
};

/**
 * Pointer handlers for one picture: pinch and double-tap zoom, panning a
 * zoomed picture and dragging an unzoomed one away. Sideways drags of an
 * unzoomed picture are left to the carousel.
 */
export const useSlideGestures = ({
  box,
  boxRef,
  onClose,
  onDragProgress,
  shouldReduceMotion,
  tapClose,
  viewport,
  zoom,
}: {
  box: Size;
  boxRef: React.RefObject<HTMLDivElement | null>;
  onClose: () => void;
  onDragProgress: (opacity: number) => void;
  shouldReduceMotion: boolean | null;
  tapClose: ReturnType<typeof useTapClose>;
  viewport: Size;
  zoom: SlideZoom;
}) => {
  const { current, focalOf, reset, scale, settle, toggleZoomAt, x, y } = zoom;
  const gesture = React.useRef<GestureState>({
    lastTap: null,
    mode: "idle",
    origin: { scale: 1, x: 0, y: 0 },
    pinch: null,
    pointers: new Map(),
    start: { x: 0, y: 0 },
  });

  const beginPinch = () => {
    const state = gesture.current;
    const [a, b] = [...state.pointers.values()];
    if (!a || !b) return;
    // The first finger may have been dragging the picture away.
    if (state.mode === "dismiss") onDragProgress(1);
    state.mode = "pinch";
    state.pinch = {
      distance: Math.max(1, distance(a, b)),
      mid: midpoint(a, b),
      origin: current(),
    };
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    // A second press is a double tap or a new gesture, never the close.
    tapClose.cancel();
    const state = gesture.current;
    state.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    event.currentTarget.setPointerCapture(event.pointerId);
    scale.stop();
    x.stop();
    y.stop();

    if (state.pointers.size === 1) {
      state.mode = "pending";
      state.start = { x: event.clientX, y: event.clientY };
      state.origin = current();
    } else if (state.pointers.size === 2) {
      beginPinch();
    }
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = gesture.current;
    if (!state.pointers.has(event.pointerId)) return;
    state.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (state.mode === "pinch" && state.pinch) {
      const [a, b] = [...state.pointers.values()];
      if (!a || !b) return;
      const mid = midpoint(a, b);
      const next = softScale(
        (state.pinch.origin.scale * distance(a, b)) / state.pinch.distance,
      );
      const zoomed = zoomAround(
        state.pinch.origin,
        next,
        focalOf(state.pinch.mid),
      );
      scale.set(next);
      x.set(zoomed.x + mid.x - state.pinch.mid.x);
      y.set(zoomed.y + mid.y - state.pinch.mid.y);

      return;
    }

    const dx = event.clientX - state.start.x;
    const dy = event.clientY - state.start.y;
    if (state.mode === "pending") {
      if (Math.hypot(dx, dy) < TAP_SLOP) return;
      if (state.origin.scale > ZOOMED) state.mode = "pan";
      else if (Math.abs(dy) > Math.abs(dx)) state.mode = "dismiss";
      else {
        // Sideways on an unzoomed picture: the carousel's drag. The press may
        // have stopped the picture on its way back to the middle.
        state.mode = "swipe";
        reset();
        onDragProgress(1);
      }
    }

    if (state.mode === "pan") {
      const bounds = panBounds(box, viewport, scale.get());
      x.set(rubberBand(state.origin.x + dx, bounds.x, viewport.width));
      y.set(rubberBand(state.origin.y + dy, bounds.y, viewport.height));
    } else if (state.mode === "dismiss") {
      x.set(dx);
      y.set(dy);
      onDragProgress(dragBackdropOpacity({ x: dx, y: dy }));
    }
  };

  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = gesture.current;
    if (!state.pointers.delete(event.pointerId)) return;

    if (state.mode === "pinch") {
      const [rest] = [...state.pointers.values()];
      if (rest) {
        // One finger stays: a zoomed picture carries on panning from here; one
        // pinched below its size springs back now, before that finger lifts.
        state.start = rest;
        if (scale.get() > ZOOMED) {
          state.mode = "pan";
          state.origin = current();
        } else {
          state.mode = "swipe";
          reset();
        }

        return;
      }
      state.mode = "idle";
      state.lastTap = null;
      settle(clampZoomState(current(), box, viewport));

      return;
    }
    if (state.pointers.size > 0) return;

    const mode = state.mode;
    state.mode = "idle";

    if (mode === "pan") {
      const bounds = panBounds(box, viewport, scale.get());
      if (shouldReduceMotion) {
        settle(clampZoomState(current(), box, viewport));

        return;
      }
      void animate(x, x.get(), {
        ...GLIDE,
        max: bounds.x,
        min: -bounds.x,
        velocity: x.getVelocity(),
      });
      void animate(y, y.get(), {
        ...GLIDE,
        max: bounds.y,
        min: -bounds.y,
        velocity: y.getVelocity(),
      });

      return;
    }

    if (mode === "dismiss") {
      const offset = { x: x.get(), y: y.get() };
      const velocity = { x: x.getVelocity(), y: y.getVelocity() };
      if (shouldDismissZoom({ offset, velocity })) {
        onClose();

        return;
      }
      if (shouldReduceMotion) {
        x.jump(0);
        y.jump(0);
        onDragProgress(1);

        return;
      }
      void animate(x, 0, SPRING_BACK);
      void animate(y, 0, {
        ...SPRING_BACK,
        onComplete: () => {
          onDragProgress(1);
        },
        onUpdate: () => {
          onDragProgress(dragBackdropOpacity({ x: x.get(), y: y.get() }));
        },
      });

      return;
    }

    if (mode !== "pending" || event.type === "pointercancel") return;

    // A tap: beside the picture closes, twice on it zooms, once on an
    // unzoomed one closes - at once for a mouse, which zooms with the wheel,
    // and after the double-tap window for a finger or pen.
    const point = { x: event.clientX, y: event.clientY };
    // By position: the captured pointer's events all target the slide.
    const rect = boxRef.current?.getBoundingClientRect();
    if (
      !rect ||
      point.x < rect.left ||
      point.x > rect.right ||
      point.y < rect.top ||
      point.y > rect.bottom
    ) {
      onClose();

      return;
    }
    const last = state.lastTap;
    if (
      last &&
      event.timeStamp - last.time < DOUBLE_TAP_MS &&
      distance(last, point) < DOUBLE_TAP_DISTANCE
    ) {
      state.lastTap = null;
      toggleZoomAt(focalOf(point));

      return;
    }
    const unzoomed = scale.get() <= ZOOMED;
    if (unzoomed && event.pointerType === "mouse") {
      state.lastTap = null;
      onClose();

      return;
    }
    state.lastTap = { ...point, time: event.timeStamp };
    if (!unzoomed) return;
    tapClose.schedule(() => {
      state.lastTap = null;
      onClose();
    });
  };

  return {
    onPointerCancel: onPointerUp,
    onPointerDown,
    onPointerMove,
    onPointerUp,
  };
};
