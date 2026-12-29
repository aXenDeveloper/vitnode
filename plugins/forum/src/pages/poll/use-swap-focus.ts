import React from "react";

/**
 * Keeps keyboard focus when pressing a control replaces it with another: call
 * `request` in the handler and give `ref` to the element that takes its place.
 */
export const useSwapFocus = () => {
  const requested = React.useRef(false);
  const ref = React.useCallback((element: HTMLElement | null) => {
    if (!element || !requested.current) return;
    requested.current = false;
    element.focus();
  }, []);
  const request = React.useCallback(() => {
    requested.current = true;
  }, []);

  return { ref, request };
};
