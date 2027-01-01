import type React from "react";

import { useEffect, useLayoutEffect, useRef } from "react";

import { useReducedMotion } from "@/hooks/use-reduced-motion";

import { GLIDE_EASING, GLIDE_MS } from "./column-motion";

/**
 * Eases `element` from the `previous` height to its own, in time with the
 * rows. What lies below the viewport is left out of the travel, so the end of
 * a long table doesn't race past.
 */
export const glideHeightDataTable = (
  element: HTMLElement,
  previous: null | number,
): Animation | null => {
  const { height: next, top } = element.getBoundingClientRect();
  if (previous === null || Math.abs(previous - next) < 1) return null;

  const visible =
    (element.ownerDocument.defaultView?.innerHeight ?? Infinity) - top;
  const from = Math.min(previous, Math.max(visible, next));
  const to = Math.min(next, Math.max(visible, previous));
  if (Math.abs(from - to) < 1) return null;

  return element.animate(
    // The footer has to move with the edge, which a transform can't do. One
    // element, and only after its rows were replaced.
    [
      // react-doctor-disable-next-line react-doctor/no-layout-property-animation
      { height: `${from}px`, overflow: "clip" },
      // react-doctor-disable-next-line react-doctor/no-layout-property-animation
      { height: `${to}px`, overflow: "clip" },
    ],
    { duration: GLIDE_MS, easing: GLIDE_EASING },
  );
};

/** Grows and shrinks the element with its content when `contentKey` changes. */
export const useHeightGlideDataTable = (
  ref: React.RefObject<HTMLElement | null>,
  contentKey: unknown,
) => {
  const shouldReduceMotion = useReducedMotion();
  const heightRef = useRef<null | number>(null);
  const animationRef = useRef<Animation | null>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    // A glide cut short goes on from the height it had reached.
    animationRef.current?.cancel();
    animationRef.current = shouldReduceMotion
      ? null
      : glideHeightDataTable(element, heightRef.current);
  }, [contentKey, ref, shouldReduceMotion]);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      heightRef.current = element.getBoundingClientRect().height;
    });
    observer.observe(element);

    return () => {
      observer.disconnect();
      animationRef.current?.cancel();
    };
  }, [ref]);
};
