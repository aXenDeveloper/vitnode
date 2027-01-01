import React from "react";

// Safari has no `requestIdleCallback`.
const FALLBACK_MS = 1500;
const TIMEOUT_MS = 4000;

/**
 * Runs `prepare` once the page is idle on phones, where a tap gives no hover
 * warning, so what it loads is ready by the first tap. `prepare` must be
 * stable. Wider screens prepare on hover or focus instead.
 */
export const useIdlePrepare = (prepare: () => void, enabled = true) => {
  React.useEffect(() => {
    if (!enabled || !window.matchMedia("(width < 40rem)").matches) return;
    if (typeof window.requestIdleCallback !== "function") {
      const timer = window.setTimeout(prepare, FALLBACK_MS);

      return () => window.clearTimeout(timer);
    }
    const handle = window.requestIdleCallback(prepare, { timeout: TIMEOUT_MS });

    return () => window.cancelIdleCallback(handle);
  }, [enabled, prepare]);
};
