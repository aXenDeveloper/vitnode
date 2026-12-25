import React from "react";

const DURATION_MS = 220;

/**
 * Slides children with a `data-reorder` id from where they were to where they
 * are after `order` changed, so a row or window that moves is seen moving. New
 * children and the first render do not move; neither does anything with reduced
 * motion. Put the ref on a positioned element.
 */
export const useReorderMotion = <Element extends HTMLElement>(
  order: string,
): React.RefObject<Element | null> => {
  const container = React.useRef<Element>(null);
  const places = React.useRef(new Map<string, { x: number; y: number }>());

  React.useLayoutEffect(() => {
    const before = places.current;
    const after = new Map<string, { x: number; y: number }>();
    const isStill = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    for (const element of container.current?.querySelectorAll<HTMLElement>(
      "[data-reorder]",
    ) ?? []) {
      const id = element.dataset.reorder ?? "";
      const place = { x: element.offsetLeft, y: element.offsetTop };
      after.set(id, place);
      const old = before.get(id);
      if (!old || isStill || element.dataset.dragging) continue;
      const x = old.x - place.x;
      const y = old.y - place.y;
      if (x === 0 && y === 0) continue;
      element.animate(
        [{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }],
        { duration: DURATION_MS, easing: "cubic-bezier(0.4, 0, 0.2, 1)" },
      );
    }
    places.current = after;
  }, [order]);

  return container;
};
