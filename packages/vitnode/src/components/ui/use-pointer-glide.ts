import React from "react";

import { glideHighlightFrom } from "./glide-highlight";

/**
 * Lets the highlight of a listbox follow the pointer while keyboard moves stay
 * instant. Mark the background of the active row with `data-glide` and call
 * `leave` right before the pointer activates another row.
 */
export const usePointerGlide = <T extends HTMLElement>(
  list: React.RefObject<null | T>,
) => {
  const from = React.useRef<DOMRect | null>(null);
  const find = () => list.current?.querySelector("[data-glide]");

  React.useLayoutEffect(() => {
    if (!from.current) return;
    const next = find();
    if (next) glideHighlightFrom(next, from.current);
    from.current = null;
  });

  return {
    leave: () => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      from.current = find()?.getBoundingClientRect() ?? null;
    },
  };
};
