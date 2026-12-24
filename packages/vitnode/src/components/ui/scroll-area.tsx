import { ScrollArea as ScrollAreaPrimitive } from "@base-ui/react/scroll-area";
import { cn } from "cn";
import React from "react";

type ScrollBarProps = React.ComponentProps<
  typeof ScrollAreaPrimitive.Scrollbar
>;

/**
 * Native scrolling with draggable bars and edge fades on each overflowing axis.
 * Constrain the height for a list or use a wide child for a horizontal row.
 * The ref points to the root. Accessible names label the focusable viewport.
 */
const ScrollArea = ({
  "aria-label": label,
  "aria-labelledby": labelledBy,
  className,
  children,
  ...props
}: React.ComponentProps<typeof ScrollAreaPrimitive.Root>) => {
  const viewportRef = React.useRef<HTMLDivElement>(null);

  // Page on a bare track press. Leave thumb capture and dragging to Base UI.
  const pageOnTrackPress: ScrollBarProps["onPointerDown"] = event => {
    const track = event.currentTarget;
    const viewport = viewportRef.current;
    const thumb = track.firstElementChild;
    if (event.button !== 0 || event.target !== track || !viewport || !thumb)
      return;

    event.preventBaseUIHandler();
    const vertical = track.dataset.orientation === "vertical";
    const bounds = thumb.getBoundingClientRect();
    const before = vertical
      ? event.clientY < bounds.top
      : event.clientX < bounds.left;
    const direction = before ? -1 : 1;
    viewport.scrollBy({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
      left: vertical ? 0 : direction * viewport.clientWidth,
      top: vertical ? direction * viewport.clientHeight : 0,
    });
  };

  return (
    <ScrollAreaPrimitive.Root
      className={state =>
        cn(
          "relative min-h-0 min-w-0",
          typeof className === "function" ? className(state) : className,
        )
      }
      data-slot="scroll-area"
      {...props}
    >
      <ScrollAreaPrimitive.Viewport
        aria-label={label}
        aria-labelledby={labelledBy}
        className={cn(
          "focus-visible:outline-ring size-full rounded-[inherit] focus-visible:outline-2 focus-visible:-outline-offset-2",
          "[--fade-y:linear-gradient(to_bottom,transparent,#000_min(--spacing(7),var(--scroll-area-overflow-y-start,0px)),#000_calc(100%-min(--spacing(7),var(--scroll-area-overflow-y-end,0px))),transparent)]",
          "[--fade-direction:to_right] [--fade-x:linear-gradient(var(--fade-direction),transparent,#000_min(--spacing(7),var(--scroll-area-overflow-x-start,0px)),#000_calc(100%-min(--spacing(7),var(--scroll-area-overflow-x-end,0px))),transparent)] rtl:[--fade-direction:to_left]",
          "[mask-image:var(--fade-y),var(--fade-x)] mask-intersect focus-visible:[mask-image:none] has-focus-visible:[mask-image:none]",
          "motion-safe:ease-fluid motion-safe:transition-[--scroll-area-overflow-x-start,--scroll-area-overflow-x-end,--scroll-area-overflow-y-start,--scroll-area-overflow-y-end] motion-safe:duration-150",
        )}
        data-slot="scroll-area-viewport"
        ref={viewportRef}
        role={label || labelledBy ? "region" : undefined}
      >
        <ScrollAreaPrimitive.Content data-slot="scroll-area-content">
          {children}
        </ScrollAreaPrimitive.Content>
      </ScrollAreaPrimitive.Viewport>
      <ScrollBar onPointerDown={pageOnTrackPress} />
      <ScrollBar onPointerDown={pageOnTrackPress} orientation="horizontal" />
      <ScrollAreaPrimitive.Corner />
    </ScrollAreaPrimitive.Root>
  );
};

/** A draggable bar for a Base UI scroll area. Defaults to the vertical axis. */
const ScrollBar = ({
  className,
  orientation = "vertical",
  ...props
}: ScrollBarProps) => (
  <ScrollAreaPrimitive.Scrollbar
    className={state =>
      cn(
        "group/scrollbar ease-fluid z-10 flex p-0.5 opacity-0 transition-opacity duration-200 select-none active:opacity-100 data-hovering:opacity-100 data-hovering:duration-150 data-scrolling:opacity-100 data-scrolling:duration-150 motion-reduce:transition-none pointer-coarse:pointer-events-none",
        orientation === "vertical" ? "w-3" : "h-3 flex-col",
        typeof className === "function" ? className(state) : className,
      )
    }
    data-slot="scroll-area-scrollbar"
    orientation={orientation}
    {...props}
  >
    <ScrollAreaPrimitive.Thumb
      className={cn(
        "before:bg-foreground/25 before:ease-fluid group-hover/scrollbar:before:bg-foreground/40 group-active/scrollbar:before:bg-foreground/50 relative flex-1 before:absolute before:inset-0 before:rounded-full before:transition-[background-color,scale] before:duration-150 motion-reduce:before:transition-none forced-colors:before:bg-[CanvasText]",
        orientation === "vertical"
          ? "before:origin-right before:scale-x-75 group-hover/scrollbar:before:scale-x-100 group-active/scrollbar:before:scale-x-100 rtl:before:origin-left pointer-coarse:before:scale-x-50"
          : "before:origin-bottom before:scale-y-75 group-hover/scrollbar:before:scale-y-100 group-active/scrollbar:before:scale-y-100 pointer-coarse:before:scale-y-50",
      )}
      data-slot="scroll-area-thumb"
    />
  </ScrollAreaPrimitive.Scrollbar>
);

export { ScrollArea, ScrollBar };
