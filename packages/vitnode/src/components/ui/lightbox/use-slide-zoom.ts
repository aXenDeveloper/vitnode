import { animate, type MotionValue, useMotionValue } from "motion/react";
import React from "react";

import {
  clamp,
  clampZoomState,
  DOUBLE_TAP_ZOOM,
  MAX_ZOOM,
  MIN_ZOOM,
  type Point,
  type Size,
  wheelZoomFactor,
  zoomAround,
  type ZoomState,
} from "./utils";

/** Past this scale a picture counts as zoomed. */
export const ZOOMED = 1.01;

/** Zoom, pan and snap-back: quick, no overshoot, keeps the finger's velocity. */
const SETTLE = { bounce: 0, type: "spring", visualDuration: 0.3 } as const;

const AT_REST: ZoomState = { scale: 1, x: 0, y: 0 };

export interface SlideZoom {
  /** Where the picture is now, mid-animation included. */
  current: () => ZoomState;
  /** A point on screen relative to the middle of the picture at rest. */
  focalOf: (point: Point) => Point;
  /** Unzoomed and centred at once. */
  jumpToRest: () => void;
  /** Unzoomed and centred, eased. */
  reset: () => void;
  scale: MotionValue<number>;
  /** Eases to `target`, or jumps there with reduced motion. */
  settle: (target: ZoomState) => void;
  /** Zoomed in far enough to need the largest file. */
  sharp: boolean;
  toggleZoomAt: (focal: Point) => void;
  x: MotionValue<number>;
  y: MotionValue<number>;
  zoomBy: (factor: number) => void;
  zoomed: boolean;
}

/** Zoom and position of one picture, with wheel and trackpad zoom while `active`. */
export const useSlideZoom = ({
  active,
  box,
  onZoomChange,
  shouldReduceMotion,
  surfaceRef,
  viewport,
}: {
  active: boolean;
  box: Size;
  onZoomChange: (zoomed: boolean) => void;
  shouldReduceMotion: boolean | null;
  surfaceRef: React.RefObject<HTMLDivElement | null>;
  viewport: Size;
}): SlideZoom => {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const scale = useMotionValue(1);
  const zoomedRef = React.useRef(false);
  const [zoomed, setZoomed] = React.useState(false);
  // Once zoomed in far, `sizes` asks for the largest file there is.
  const [sharp, setSharp] = React.useState(false);

  const current = (): ZoomState => ({
    scale: scale.get(),
    x: x.get(),
    y: y.get(),
  });

  const reportZoom = (next: number) => {
    const zoomed = next > ZOOMED;
    if (zoomed !== zoomedRef.current) {
      zoomedRef.current = zoomed;
      setZoomed(zoomed);
      onZoomChange(zoomed);
    }
    if (next > 1.5) setSharp(true);
  };

  const settle = (
    target: ZoomState,
    transition: {
      bounce: number;
      type: "spring";
      visualDuration: number;
    } = SETTLE,
  ) => {
    reportZoom(target.scale);
    if (shouldReduceMotion) {
      scale.jump(target.scale);
      x.jump(target.x);
      y.jump(target.y);

      return;
    }
    void animate(scale, target.scale, transition);
    void animate(x, target.x, transition);
    void animate(y, target.y, transition);
  };

  // Relative to the middle of the picture at rest, which is the middle of
  // the slide.
  const focalOf = (point: Point): Point => {
    const rect = surfaceRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };

    return {
      x: point.x - (rect.left + rect.width / 2),
      y: point.y - (rect.top + rect.height / 2),
    };
  };

  const zoomTo = (next: number, focal: Point) => {
    settle(clampZoomState(zoomAround(current(), next, focal), box, viewport));
  };

  const toggleZoomAt = (focal: Point) => {
    if (scale.get() > ZOOMED) {
      settle(AT_REST);

      return;
    }
    zoomTo(DOUBLE_TAP_ZOOM, focal);
  };

  const jumpToRest = () => {
    scale.jump(1);
    x.jump(0);
    y.jump(0);
    zoomedRef.current = false;
    setZoomed(false);
  };

  const zoomBy = (factor: number) => {
    zoomTo(clamp(scale.get() * factor, MIN_ZOOM, MAX_ZOOM), { x: 0, y: 0 });
  };

  // Wheel zoom needs a non-passive listener to keep the page from scrolling.
  React.useEffect(() => {
    const surface = surfaceRef.current;
    if (!surface || !active) return;

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      // A sideways trackpad swipe is not a zoom.
      if (!event.ctrlKey && Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
        return;
      }
      const next = clamp(
        scale.get() * wheelZoomFactor(event),
        MIN_ZOOM,
        MAX_ZOOM,
      );
      const target = clampZoomState(
        zoomAround(
          current(),
          next,
          focalOf({ x: event.clientX, y: event.clientY }),
        ),
        box,
        viewport,
      );
      // A mouse wheel moves in notches: ease between them. A trackpad sends
      // a stream of small steps that already read as continuous.
      if (event.deltaMode !== 0 || Math.abs(event.deltaY) >= 40) {
        settle(target, { ...SETTLE, visualDuration: 0.15 });

        return;
      }
      scale.jump(target.scale);
      x.jump(target.x);
      y.jump(target.y);
      reportZoom(target.scale);
    };
    surface.addEventListener("wheel", onWheel, { passive: false });

    return () => {
      surface.removeEventListener("wheel", onWheel);
    };
  });

  return {
    current,
    focalOf,
    jumpToRest,
    reset: () => {
      settle(AT_REST);
    },
    scale,
    settle,
    sharp,
    toggleZoomAt,
    x,
    y,
    zoomBy,
    zoomed,
  };
};
