import {
  imagePlaceholderColor,
  imagePlaceholderDataUrl,
} from "@vitnode/api/lib/shared/images";
import { cn } from "cn";
import { useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import React from "react";

import type { LightboxItem } from "./types";

import { LIGHTBOX_VIEW_TRANSITION_NAME } from "./types";
import { useSlideGestures, useTapClose } from "./use-slide-gestures";
import { useSlideZoom } from "./use-slide-zoom";
import { fitZoomedRect, MAX_ZOOM } from "./utils";

/** What the viewer's buttons and keys do to the picture on show. */
export interface LightboxSlideHandle {
  /** Unzoomed at once (and any tap-to-close dropped), for a picture moved away from. */
  jumpToRest: () => void;
  reset: () => void;
  toggleZoom: () => void;
  zoomBy: (factor: number) => void;
}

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
  const tapClose = useTapClose();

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
  const zoom = useSlideZoom({
    active,
    box,
    onZoomChange,
    shouldReduceMotion,
    surfaceRef,
    viewport,
  });
  const gestures = useSlideGestures({
    box,
    boxRef,
    onClose,
    onDragProgress,
    shouldReduceMotion,
    tapClose,
    viewport,
    zoom,
  });

  React.useImperativeHandle(ref, () => ({
    jumpToRest: () => {
      tapClose.cancel();
      zoom.jumpToRest();
    },
    reset: zoom.reset,
    toggleZoom: () => {
      zoom.toggleZoomAt({ x: 0, y: 0 });
    },
    zoomBy: zoom.zoomBy,
  }));

  const placeholderColor = React.useMemo(
    () => imagePlaceholderColor(item.placeholder),
    [item.placeholder],
  );
  const placeholderBlur = React.useMemo(
    () => (base.src ? null : imagePlaceholderDataUrl(item.placeholder)),
    [base.src, item.placeholder],
  );

  return (
    <div
      className={cn(
        "absolute inset-0 touch-none select-none",
        zoom.zoomed ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-out",
      )}
      data-slot="lightbox-slide"
      {...gestures}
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
          scale: zoom.scale,
          top: box.top,
          viewTransitionName: active
            ? LIGHTBOX_VIEW_TRANSITION_NAME
            : undefined,
          width: box.width,
          x: zoom.x,
          y: zoom.y,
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
            sizes={`${Math.ceil(box.width * (zoom.sharp ? MAX_ZOOM : 1))}px`}
            src={item.src}
            srcSet={item.srcSet ?? undefined}
          />
        ) : null}
      </m.div>
    </div>
  );
};
