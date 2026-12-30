import {
  imagePlaceholderColor,
  imagePlaceholderDataUrl,
} from "@vitnode/api/lib/shared/images";
import { cn } from "cn";
import { animate, useMotionValue, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import React from "react";

import type { LightboxItem } from "./types";

import { LIGHTBOX_VIEW_TRANSITION_NAME } from "./types";
import {
  clamp,
  clampZoomState,
  DOUBLE_TAP_ZOOM,
  dragBackdropOpacity,
  fitZoomedRect,
  MAX_ZOOM,
  MIN_ZOOM,
  panBounds,
  rubberBand,
  shouldDismissZoom,
  wheelZoomFactor,
  zoomAround,
  type ZoomState,
} from "./utils";

/** What the viewer's buttons and keys do to the picture on show. */
export interface LightboxSlideHandle {
  /** Unzoomed at once (and any tap-to-close dropped), for a picture moved away from. */
  jumpToRest: () => void;
  reset: () => void;
  toggleZoom: () => void;
  zoomBy: (factor: number) => void;
}

interface Point {
  x: number;
  y: number;
}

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
const ZOOMED = 1.01;

/** Zoom, pan and snap-back: quick, no overshoot, keeps the finger's velocity. */
const SETTLE = { bounce: 0, type: "spring", visualDuration: 0.3 } as const;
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

const useViewport = () => {
  const read = () => ({ height: window.innerHeight, width: window.innerWidth });
  const [viewport, setViewport] = React.useState(read);

  React.useEffect(() => {
    const onResize = () => {
      setViewport(read());
    };
    window.addEventListener("resize", onResize);

    return () => {
      window.removeEventListener("resize", onResize);
    };
  }, []);

  return viewport;
};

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
 * One picture of the viewer, fitted to the screen. Owns every gesture on it:
 * pinch, double-tap and wheel zoom, panning a zoomed picture (with momentum
 * and rubber-banded edges) and dragging an unzoomed one away to close.
 * Horizontal drags of an unzoomed picture are left to the carousel.
 */
export const LightboxSlide = ({
  active,
  item,
  near,
  onClose,
  onDragProgress,
  onZoomChange,
  ref,
}: {
  active: boolean;
  item: LightboxItem;
  /** On show or next to it: loads the full picture. */
  near: boolean;
  onClose: () => void;
  /** 1 at rest, lower as the picture is dragged away: fades the backdrop. */
  onDragProgress: (opacity: number) => void;
  onZoomChange: (zoomed: boolean) => void;
  ref?: React.Ref<LightboxSlideHandle>;
}) => {
  const surfaceRef = React.useRef<HTMLDivElement>(null);
  const boxRef = React.useRef<HTMLDivElement>(null);
  const viewport = useViewport();
  const shouldReduceMotion = useReducedMotion();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const scale = useMotionValue(1);
  const zoomedRef = React.useRef(false);
  const [zoomed, setZoomed] = React.useState(false);
  // A tap on an unzoomed picture closes once no second tap (a zoom) follows.
  const closeTimerRef = React.useRef<null | number>(null);
  const cancelTapClose = () => {
    if (closeTimerRef.current === null) return;
    window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = null;
  };

  React.useEffect(() => cancelTapClose, []);
  // Once zoomed in far, `sizes` asks for the largest file there is.
  const [sharp, setSharp] = React.useState(false);

  // What the page already shows, so the viewer opens on a loaded picture and
  // the view transition captures it rather than an empty box.
  const [base] = React.useState(() => {
    const thumb = item.thumb();
    const source = thumb?.currentSrc;

    return {
      aspectRatio:
        item.aspectRatio ??
        (thumb?.naturalWidth && thumb.naturalHeight
          ? thumb.naturalWidth / thumb.naturalHeight
          : null),
      src: source && source !== item.src ? source : null,
    };
  });
  const [aspectRatio, setAspectRatio] = React.useState(base.aspectRatio);

  const box = fitZoomedRect(
    aspectRatio ?? 4 / 3,
    {
      height: viewport.height,
      padding: viewport.width < 640 ? 0 : 64,
      width: viewport.width,
    },
    item.natural,
  );
  const placeholderColor = React.useMemo(
    () => imagePlaceholderColor(item.placeholder),
    [item.placeholder],
  );
  const placeholderBlur = React.useMemo(
    () => (base.src ? null : imagePlaceholderDataUrl(item.placeholder)),
    [base.src, item.placeholder],
  );

  const gesture = React.useRef<GestureState>({
    lastTap: null,
    mode: "idle",
    origin: { scale: 1, x: 0, y: 0 },
    pinch: null,
    pointers: new Map(),
    start: { x: 0, y: 0 },
  });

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
      settle({ scale: 1, x: 0, y: 0 });

      return;
    }
    zoomTo(DOUBLE_TAP_ZOOM, focal);
  };

  React.useImperativeHandle(ref, () => ({
    jumpToRest: () => {
      cancelTapClose();
      scale.jump(1);
      x.jump(0);
      y.jump(0);
      zoomedRef.current = false;
      setZoomed(false);
    },
    reset: () => {
      settle({ scale: 1, x: 0, y: 0 });
    },
    toggleZoom: () => {
      toggleZoomAt({ x: 0, y: 0 });
    },
    zoomBy: factor => {
      zoomTo(clamp(scale.get() * factor, MIN_ZOOM, MAX_ZOOM), { x: 0, y: 0 });
    },
  }));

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
    cancelTapClose();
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
        settle({ scale: 1, x: 0, y: 0 });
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
          settle({ scale: 1, x: 0, y: 0 });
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
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      state.lastTap = null;
      onClose();
    }, DOUBLE_TAP_MS);
  };

  return (
    <div
      className={cn(
        "absolute inset-0 touch-none select-none",
        zoomed ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-out",
      )}
      data-slot="lightbox-slide"
      onPointerCancel={onPointerUp}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      ref={surfaceRef}
    >
      <m.div
        className="absolute overflow-hidden"
        ref={boxRef}
        style={{
          backgroundColor: placeholderColor ?? undefined,
          backgroundImage: placeholderBlur
            ? `url(${placeholderBlur})`
            : undefined,
          backgroundSize: "cover",
          height: box.height,
          left: box.left,
          scale,
          top: box.top,
          viewTransitionName: active
            ? LIGHTBOX_VIEW_TRANSITION_NAME
            : undefined,
          width: box.width,
          x,
          y,
        }}
      >
        {base.src ? (
          <img
            alt=""
            aria-hidden="true"
            className="absolute inset-0 size-full object-cover"
            draggable={false}
            src={base.src}
          />
        ) : null}
        {near ? (
          <img
            alt={item.alt}
            className="absolute inset-0 size-full object-cover"
            decoding="async"
            draggable={false}
            onLoad={event => {
              const image = event.currentTarget;
              if (!aspectRatio && image.naturalWidth && image.naturalHeight) {
                setAspectRatio(image.naturalWidth / image.naturalHeight);
              }
            }}
            sizes={`${Math.ceil(box.width * (sharp ? MAX_ZOOM : 1))}px`}
            src={item.src}
            srcSet={item.srcSet ?? undefined}
          />
        ) : null}
      </m.div>
    </div>
  );
};
