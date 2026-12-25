import React from "react";

const subscribe = (notify: () => void) => {
  window.addEventListener("resize", notify);

  return () => window.removeEventListener("resize", notify);
};
const zero = () => 0;

/** The browser window's inner width, in CSS pixels. */
export const useWindowWidth = (): number =>
  React.useSyncExternalStore(subscribe, () => window.innerWidth, zero);
export const useWindowHeight = (): number =>
  React.useSyncExternalStore(subscribe, () => window.innerHeight, zero);

// Also a phone on its side and a page zoomed far in: a window of the dock would
// be taller than the screen there.
const FULL_SCREEN = "(width < 40rem), (height < 28rem)";
const subscribeFullScreen = (notify: () => void) => {
  const media = window.matchMedia(FULL_SCREEN);
  media.addEventListener("change", notify);

  return () => media.removeEventListener("change", notify);
};

/** One thread fills the screen instead of standing at the bottom of the page. */
export const useIsFullScreen = (): boolean =>
  React.useSyncExternalStore(
    subscribeFullScreen,
    () => window.matchMedia(FULL_SCREEN).matches,
    () => false,
  );

/**
 * Keeps an element on the part of the screen the on-screen keyboard leaves
 * free. Browsers move the page instead of resizing it, so `dvh` is not enough.
 */
export const useVisualViewport = (): React.RefCallback<HTMLElement> =>
  React.useCallback((node: HTMLElement | null) => {
    const viewport = window.visualViewport;
    if (!node || !viewport) return;
    const place = (): void => {
      // While pinch-zoomed the visible part is a detail of the page, not its size.
      const isZoomed = viewport.scale > 1.01;
      node.style.height = isZoomed ? "" : `${viewport.height}px`;
      node.style.top = isZoomed ? "" : `${viewport.offsetTop}px`;
    };
    place();
    viewport.addEventListener("resize", place);
    viewport.addEventListener("scroll", place);

    return () => {
      viewport.removeEventListener("resize", place);
      viewport.removeEventListener("scroll", place);
      node.style.height = "";
      node.style.top = "";
    };
  }, []);

/** Keeps the page behind a full-screen thread from scrolling. */
export const useScrollLock = (isLocked = true): void => {
  React.useEffect(() => {
    if (!isLocked) return;
    const { style } = document.documentElement;
    const before = style.overflow;
    style.overflow = "hidden";

    return () => {
      style.overflow = before;
    };
  }, [isLocked]);
};

/**
 * Takes the page behind `ref`, a child of `document.body`, out of reach of
 * keyboards and screen readers. Notices stay usable, and so do the menus and
 * dialogs opened afterwards.
 */
export const useInertPage = (
  ref: React.RefObject<HTMLElement | null>,
): void => {
  React.useEffect(() => {
    const covered = [...document.body.children].filter(
      element =>
        element instanceof HTMLElement &&
        element !== ref.current &&
        !element.inert &&
        !element.matches("script, style, [data-react-aria-top-layer]"),
    ) as HTMLElement[];
    for (const element of covered) element.inert = true;

    return () => {
      for (const element of covered) element.inert = false;
    };
  }, [ref]);
};
