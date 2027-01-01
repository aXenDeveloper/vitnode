import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import {
  CaretLeftIcon,
  CaretRightIcon,
  MagnifyingGlassMinusIcon,
  MagnifyingGlassPlusIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import useEmblaCarousel, {
  type UseEmblaCarouselType,
} from "embla-carousel-react";
import { AnimatePresence, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import React from "react";
import { useTranslations } from "use-intl";

import { MotionFeatures } from "@/components/motion-features";

import type { LightboxItem } from "./types";

import { ActionSwapIcon } from "../action-swap";
import { LightboxSlide, type LightboxSlideHandle } from "./slide";
import { setLightboxThumbHidden } from "./thumb";

const ZOOM_STEP = 1.5;

type EmblaApi = NonNullable<UseEmblaCarouselType[1]>;

/** How much smaller and dimmer a picture is one full slide off centre. */
const SLIDE_AWAY_SCALE = 0.1;
const SLIDE_AWAY_DIM = 0.6;

/**
 * Shrinks and dims each picture by how far it is from the middle, read from
 * the live scroll position: the outgoing picture recedes and the incoming one
 * grows into place, under a finger as much as after a button or key. Written
 * straight to the DOM on Embla's scroll frames; transform and opacity only.
 */
const tweenSlides = (api: EmblaApi) => {
  const snaps = api.scrollSnapList();
  if (snaps.length < 2) return;
  const progress = api.scrollProgress();
  const span = snaps.length - 1;

  api.slideNodes().forEach((node, index) => {
    const picture = node.firstElementChild;
    if (!(picture instanceof HTMLElement)) return;
    const distance = Math.min(1, Math.abs(snaps[index] - progress) * span);

    // Within a hair of the middle counts as there, so a settled picture
    // keeps no leftover transform.
    if (distance < 0.01) {
      picture.style.transform = "";
      picture.style.opacity = "";

      return;
    }
    picture.style.transform = `scale(${1 - distance * SLIDE_AWAY_SCALE})`;
    picture.style.opacity = String(1 - distance * SLIDE_AWAY_DIM);
  });
};

/**
 * The counter's number rolls like an odometer: forward pushes it up, back
 * pulls it down. `custom` is the direction, 1 or -1.
 */
const COUNT_VARIANTS = {
  center: { opacity: 1, y: "0%" },
  enter: (direction: number) => ({ opacity: 0, y: `${direction * 100}%` }),
  exit: (direction: number) => ({ opacity: 0, y: `${direction * -100}%` }),
};

/** The counter's current number, rolling to each new value. */
const RollingCount = ({
  children,
  direction,
  value,
}: {
  children: React.ReactNode;
  direction: number;
  value: number;
}) => {
  const shouldReduceMotion = useReducedMotion();
  if (shouldReduceMotion) return <>{children}</>;

  // Old and new number share one cell, so nothing beside them moves.
  return (
    <span className="grid overflow-hidden">
      <AnimatePresence custom={direction} initial={false}>
        <m.span
          animate="center"
          className="col-start-1 row-start-1 text-center"
          custom={direction}
          exit="exit"
          initial="enter"
          key={value}
          transition={{ duration: 0.25, ease: [0.32, 0.72, 0, 1] }}
          variants={COUNT_VARIANTS}
        >
          {children}
        </m.span>
      </AnimatePresence>
    </span>
  );
};

const CONTROL_CLASS_NAME =
  "[&_svg_path[opacity]]:hidden pointer-events-auto flex size-10 cursor-pointer items-center justify-center rounded-full bg-black/50 text-white outline-none transition-[background-color,scale] duration-150 ease-out hover:bg-black/70 focus-visible:ring-3 focus-visible:ring-white/60 active:scale-95 disabled:pointer-events-none disabled:opacity-0 motion-reduce:transition-none";
/** Bare chevrons beside the counter: the bottom gradient already gives contrast. */
const NAV_CONTROL_CLASS_NAME =
  "[&_svg_path[opacity]]:hidden pointer-events-auto flex size-11 cursor-pointer items-center justify-center rounded-full text-white outline-none transition-[background-color,scale,opacity] duration-150 ease-out hover:bg-white/10 focus-visible:ring-3 focus-visible:ring-white/60 active:scale-95 aria-disabled:pointer-events-none aria-disabled:opacity-30 motion-reduce:transition-none";

/**
 * The full-screen viewer of a {@link LightboxGroup}: a carousel of pictures
 * with zoom, pan and drag-to-close. Loaded on demand by the group.
 */
export const LightboxDialog = ({
  footer,
  index,
  items,
  label,
  morph,
  onClose,
  onClosed,
  onIndexChange,
  open,
}: {
  footer?: (item: LightboxItem, index: number) => React.ReactNode;
  index: number;
  items: LightboxItem[];
  label?: string;
  /** Opened by a view transition: the dialog skips its own fade. */
  morph: boolean;
  onClose: (index: number) => void;
  onClosed: () => void;
  onIndexChange: (index: number) => void;
  open: boolean;
}) => {
  const t = useTranslations("core.global.lightbox");
  const tGlobal = useTranslations("core.global");
  const shouldReduceMotion = useReducedMotion();
  const zoomedRef = React.useRef(false);
  const slidesRef = React.useRef(new Map<number, LightboxSlideHandle>());
  const activeSlide = () => slidesRef.current.get(selected);
  const backdropRef = React.useRef<HTMLDivElement>(null);
  const chromeRef = React.useRef<HTMLDivElement>(null);
  const [selected, setSelected] = React.useState(index);
  const [zoomed, setZoomed] = React.useState(false);
  const [direction, setDirection] = React.useState(1);
  // Kept the same object for the dialog's life: Embla re-initialises on new
  // options, which would snap mid-scroll to the selected picture on every
  // render.
  const [options] = React.useState(() => ({
    duration: 16,
    startIndex: index,
    // A zoomed picture pans instead, and two fingers pinch.
    watchDrag: (_api: EmblaApi, event: MouseEvent | TouchEvent) =>
      !zoomedRef.current && !("touches" in event && event.touches.length > 1),
  }));
  const [emblaRef, emblaApi] = useEmblaCarousel(options);
  const reportIndex = React.useEffectEvent(onIndexChange);

  React.useEffect(() => {
    if (!emblaApi) return;
    const onSelect = () => {
      const next = emblaApi.selectedScrollSnap();
      const previous = emblaApi.previousScrollSnap();
      // The picture left behind starts over unzoomed.
      slidesRef.current.get(previous)?.jumpToRest();
      setDirection(next >= previous ? 1 : -1);
      setSelected(next);
      zoomedRef.current = false;
      setZoomed(false);
      reportIndex(next);
    };
    emblaApi.on("select", onSelect);

    return () => {
      emblaApi.off("select", onSelect);
    };
  }, [emblaApi]);

  // With reduced motion the pictures slide without the depth, and buttons and
  // keys jump.
  React.useEffect(() => {
    if (!emblaApi || shouldReduceMotion) return;
    tweenSlides(emblaApi);
    emblaApi.on("scroll", tweenSlides);
    emblaApi.on("reInit", tweenSlides);

    return () => {
      emblaApi.off("scroll", tweenSlides);
      emblaApi.off("reInit", tweenSlides);
    };
  }, [emblaApi, shouldReduceMotion]);

  const go = (next: number) => {
    emblaApi?.scrollTo(next, shouldReduceMotion === true);
  };

  // Written straight to the DOM: it changes on every frame of a drag.
  const onDragProgress = (opacity: number) => {
    // The backdrop thins as the picture is dragged: its page copy would show
    // through, so it steps aside until the picture springs back.
    setLightboxThumbHidden(items[selected]?.thumb(), opacity < 1);
    if (backdropRef.current) {
      backdropRef.current.style.opacity = opacity < 1 ? String(opacity) : "";
    }
    if (chromeRef.current) {
      chromeRef.current.style.opacity =
        opacity < 1 ? String(Math.max(0, opacity * 2 - 1)) : "";
    }
  };

  const item = items[selected];
  const total = items.length;

  return (
    <MotionFeatures>
      <DialogPrimitive.Root
        onOpenChange={next => {
          if (!next) onClose(selected);
        }}
        onOpenChangeComplete={next => {
          if (!next) onClosed();
        }}
        open={open}
      >
        <DialogPrimitive.Portal>
          <DialogPrimitive.Backdrop
            className={cn(
              "reduced-transparency:bg-black fixed inset-0 z-50 bg-black/90",
              !morph &&
                "transition-opacity duration-(--motion-dialog-enter) ease-out data-ending-style:opacity-0 data-ending-style:duration-(--motion-dialog-exit) data-starting-style:opacity-0 starting:opacity-0",
            )}
            data-slot="lightbox-backdrop"
            ref={backdropRef}
          />
          <DialogPrimitive.Popup
            aria-label={label ?? t("title")}
            className={cn(
              "fixed inset-0 z-50 text-white outline-none",
              !morph &&
                "transition-[opacity,scale] duration-(--motion-dialog-enter) ease-[cubic-bezier(0.32,0.72,0,1)] data-ending-style:scale-98 data-ending-style:opacity-0 data-ending-style:duration-(--motion-dialog-exit) data-starting-style:scale-97 data-starting-style:opacity-0 motion-reduce:data-ending-style:scale-100 motion-reduce:data-starting-style:scale-100 starting:scale-97 starting:opacity-0 motion-reduce:starting:scale-100",
            )}
            data-slot="lightbox"
            onKeyDown={event => {
              // Browser zoom and history shortcuts keep working.
              if (event.altKey || event.ctrlKey || event.metaKey) return;
              if (event.key === "ArrowLeft") go(selected - 1);
              else if (event.key === "ArrowRight") go(selected + 1);
              else if (event.key === "+" || event.key === "=") {
                activeSlide()?.zoomBy(ZOOM_STEP);
              } else if (event.key === "-") {
                activeSlide()?.zoomBy(1 / ZOOM_STEP);
              } else if (event.key === "0") activeSlide()?.reset();
              else return;
              event.preventDefault();
            }}
          >
            <div className="size-full overflow-hidden" ref={emblaRef}>
              {/* Starts on the opened picture before Embla measures, so the
                  view transition captures the right slide. */}
              <div
                className="flex h-full"
                style={{ transform: `translate3d(${-index * 100}%, 0, 0)` }}
              >
                {items.map((slide, slideIndex) => (
                  <div
                    aria-hidden={slideIndex !== selected}
                    aria-label={t("position", {
                      current: slideIndex + 1,
                      total,
                    })}
                    aria-roledescription="slide"
                    className="relative h-full min-w-0 flex-[0_0_100%]"
                    key={slide.id}
                    role="group"
                  >
                    <LightboxSlide
                      active={slideIndex === selected}
                      item={slide}
                      near={Math.abs(slideIndex - selected) <= 1}
                      onClose={() => {
                        onClose(slideIndex);
                      }}
                      onDragProgress={onDragProgress}
                      onZoomChange={next => {
                        zoomedRef.current = next;
                        setZoomed(next);
                      }}
                      ref={handle => {
                        if (handle) slidesRef.current.set(slideIndex, handle);
                        else slidesRef.current.delete(slideIndex);
                      }}
                    />
                  </div>
                ))}
              </div>
            </div>

            <div
              className="pointer-events-none absolute inset-0 flex flex-col justify-between transition-opacity duration-150 motion-reduce:transition-none"
              ref={chromeRef}
            >
              <div className="flex items-center justify-end gap-2 bg-linear-to-b from-black/50 to-transparent p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pr-[max(0.75rem,env(safe-area-inset-right))] pl-[max(0.75rem,env(safe-area-inset-left))] sm:p-4 sm:pt-[max(1rem,env(safe-area-inset-top))] sm:pr-[max(1rem,env(safe-area-inset-right))] sm:pl-[max(1rem,env(safe-area-inset-left))]">
                <div className="flex items-center gap-2">
                  <button
                    aria-label={zoomed ? t("zoom_out") : t("zoom_in")}
                    className={CONTROL_CLASS_NAME}
                    onClick={() => activeSlide()?.toggleZoom()}
                    type="button"
                  >
                    <ActionSwapIcon value={zoomed ? "out" : "in"}>
                      {zoomed ? (
                        <MagnifyingGlassMinusIcon
                          className="size-5"
                          weight="duotone"
                        />
                      ) : (
                        <MagnifyingGlassPlusIcon
                          className="size-5"
                          weight="duotone"
                        />
                      )}
                    </ActionSwapIcon>
                  </button>
                  <DialogPrimitive.Close
                    aria-label={tGlobal("close")}
                    className={CONTROL_CLASS_NAME}
                  >
                    <XIcon aria-hidden="true" className="size-5" />
                  </DialogPrimitive.Close>
                </div>
              </div>

              <div className="flex min-h-16 flex-col items-center justify-end gap-2 bg-linear-to-t from-black/50 to-transparent p-4 pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] text-sm leading-relaxed">
                {footer && item ? (
                  <div className="pointer-events-auto">
                    {footer(item, selected)}
                  </div>
                ) : null}
                {total > 1 ? (
                  <div className="flex items-center gap-2">
                    <button
                      aria-disabled={selected === 0}
                      aria-label={t("previous")}
                      className={NAV_CONTROL_CLASS_NAME}
                      onClick={() => {
                        if (selected > 0) go(selected - 1);
                      }}
                      type="button"
                    >
                      <CaretLeftIcon aria-hidden="true" className="size-6" />
                    </button>
                    {/* Flex keeps the rolling number on the text's line;
                        whitespace-pre keeps the space before "of". */}
                    <p
                      aria-live="polite"
                      className="flex min-w-20 justify-center whitespace-pre text-white/90 tabular-nums"
                    >
                      <span aria-hidden="true" className="flex">
                        {t.rich("counter", {
                          current: selected + 1,
                          number: chunks => (
                            <RollingCount
                              direction={direction}
                              value={selected}
                            >
                              {chunks}
                            </RollingCount>
                          ),
                          total,
                        })}
                      </span>
                      <span className="sr-only">
                        {t("position", { current: selected + 1, total })}
                      </span>
                    </p>
                    <button
                      aria-disabled={selected === total - 1}
                      aria-label={t("next")}
                      className={NAV_CONTROL_CLASS_NAME}
                      onClick={() => {
                        if (selected < total - 1) go(selected + 1);
                      }}
                      type="button"
                    >
                      <CaretRightIcon aria-hidden="true" className="size-6" />
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          </DialogPrimitive.Popup>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </MotionFeatures>
  );
};
