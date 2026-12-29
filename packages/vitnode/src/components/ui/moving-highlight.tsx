import { cn } from "cn";
import React from "react";

/** A shared background that follows a pointer, a selection, or both. */
export const MovingHighlight = ({
  as: Tag = "span",
  className,
  hover,
  selected,
  slot,
}: {
  as?: "li" | "span";
  className: string;
  hover?: string;
  selected?: string;
  slot: string;
}) => {
  const ref = React.useRef<HTMLElement | null>(null);

  React.useLayoutEffect(() => {
    const marker = ref.current;
    const list = marker?.parentElement;
    if (!list || !marker) return;

    let pointed: HTMLElement | null = null;
    const move = (instant = false) => {
      const item =
        pointed ?? (selected && list.querySelector<HTMLElement>(selected));
      if (!item || !item.offsetWidth) {
        delete marker.dataset.visible;
        return;
      }

      const snap =
        instant ||
        marker.dataset.visible === undefined ||
        !!list.querySelector(":focus-visible");
      if (snap) marker.dataset.instant = "";
      marker.style.translate = `${item.offsetLeft}px ${item.offsetTop}px`;
      marker.style.width = `${item.offsetWidth}px`;
      marker.style.height = `${item.offsetHeight}px`;
      marker.dataset.visible = "";
      if (snap) {
        // Commit initial placement before allowing transitions between items.
        marker.getBoundingClientRect();
        delete marker.dataset.instant;
      }
    };
    const point = (event: PointerEvent) => {
      if (
        !hover ||
        event.pointerType === "touch" ||
        !(event.target instanceof Element)
      )
        return;
      const item = event.target.closest<HTMLElement>(hover);
      // Keep moving across the gaps, but clear the highlight over an
      // ellipsis, a disabled item or a previous/next button.
      if (
        event.target === list ||
        item === pointed ||
        (item && !list.contains(item))
      )
        return;
      pointed = item;
      move();
    };
    const leave = () => {
      pointed = null;
      move();
    };
    const keyboard = () => {
      pointed = null;
      move(true);
    };
    const updates = new MutationObserver(() => {
      if (pointed && (!list.contains(pointed) || selected)) pointed = null;
      move();
    });
    updates.observe(list, {
      attributeFilter: ["data-popup-open", "aria-current"],
      childList: true,
      subtree: true,
    });
    const resize =
      typeof ResizeObserver === "undefined"
        ? undefined
        : new ResizeObserver(() => move(true));
    resize?.observe(list);
    if (hover) {
      list.addEventListener("pointerover", point);
      list.addEventListener("pointerleave", leave);
      list.addEventListener("keydown", keyboard);
    }
    move(true);
    return () => {
      updates.disconnect();
      resize?.disconnect();
      list.removeEventListener("pointerover", point);
      list.removeEventListener("pointerleave", leave);
      list.removeEventListener("keydown", keyboard);
    };
  }, [hover, selected]);

  return (
    <Tag
      aria-hidden
      className={cn(
        "ease-fluid pointer-events-none absolute top-0 left-0 -z-10 opacity-0 transition-[translate,width,height,opacity] duration-200 data-instant:transition-none data-visible:opacity-100 motion-reduce:transition-none",
        className,
      )}
      data-slot={slot}
      ref={node => {
        ref.current = node;
      }}
    />
  );
};
