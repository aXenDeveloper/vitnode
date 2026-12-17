import React from "react";

/**
 * The part of the layout viewport the user can see, in CSS pixels: `top`
 * and `bottom` hidden at each end, `height` visible in between. `null` while
 * it is the whole layout viewport.
 */
export const visibleViewportBox = (
  viewport: Pick<VisualViewport, "height" | "offsetTop" | "scale">,
  layoutHeight: number,
): null | { bottom: number; height: number; top: number } => {
  // Pinch zoom also shrinks the visual viewport; a surface that followed it
  // would zoom away from the user's fingers. Only the keyboard counts.
  if (Math.abs(viewport.scale - 1) > 0.01) return null;
  const top = Math.max(0, viewport.offsetTop);
  const height = Math.min(viewport.height, layoutHeight - top);
  if (top < 1 && layoutHeight - height < 1) return null;

  return { bottom: layoutHeight - top - height, height, top };
};

const clear = (element: HTMLElement) => {
  element.style.removeProperty("--visual-viewport-top");
  element.style.removeProperty("--visual-viewport-height");
  element.style.removeProperty("--visual-viewport-bottom");
};

/**
 * Keeps fixed, full-screen layers on the part of the screen the on-screen
 * keyboard leaves visible. iOS Safari (which ignores `interactive-widget`)
 * and Android Chrome by default overlay the keyboard on the layout viewport,
 * so a bottom sheet pinned with `bottom: 0` ends up behind it, and the page
 * is panned to reveal the focused field. While `enabled`, the returned ref
 * callback's element gets `--visual-viewport-top`, `--visual-viewport-height`
 * and `--visual-viewport-bottom` (px, the keyboard's share at the bottom);
 * without a keyboard they are removed, so CSS fallbacks such as `inset-0`
 * apply.
 *
 * @example
 * const viewportRef = useVisualViewportBox(open);
 * <div
 *   className="fixed inset-x-0 top-[var(--visual-viewport-top,0px)] h-[var(--visual-viewport-height,100%)]"
 *   ref={viewportRef}
 * />
 */
export const useVisualViewportBox = (enabled = true) => {
  const [element, setElement] = React.useState<HTMLElement | null>(null);

  React.useEffect(() => {
    const viewport = window.visualViewport;
    if (!enabled || !element || !viewport) return;

    let frame = 0;
    const apply = () => {
      frame = 0;
      const box = visibleViewportBox(viewport, window.innerHeight);
      if (!box) {
        clear(element);

        return;
      }
      element.style.setProperty("--visual-viewport-top", `${box.top}px`);
      element.style.setProperty("--visual-viewport-height", `${box.height}px`);
      element.style.setProperty("--visual-viewport-bottom", `${box.bottom}px`);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(apply);
    };

    apply();
    viewport.addEventListener("resize", schedule);
    viewport.addEventListener("scroll", schedule);

    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", schedule);
      viewport.removeEventListener("scroll", schedule);
      clear(element);
    };
  }, [element, enabled]);

  return setElement;
};
