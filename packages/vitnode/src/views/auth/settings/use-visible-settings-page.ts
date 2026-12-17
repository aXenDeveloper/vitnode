import { useRouter } from "@tanstack/react-router";
import React from "react";

import { activeSettingsNavKey } from "./settings-nav";
import { settingsHeadingTop } from "./settings-page-heading";

interface ScrollRequest {
  anchor: Element | null;
  path: string;
  top: number;
}

const revealPage = (section: HTMLElement, behavior: ScrollBehavior) => {
  if (section.previousElementSibling)
    section.scrollIntoView({ block: "start", behavior });
  else window.scrollTo({ top: 0, behavior });
};

// Keep the selected link active while crossing intermediate pages. Wait for
// lazy sections that contribute to the destination's position to settle.
const scrollToSection = (
  pages: HTMLElement,
  { anchor, path, top }: ScrollRequest,
  done: () => void,
) => {
  const target = pages.querySelector<HTMLElement>(
    `[data-settings-page="${path}"]`,
  );
  if (!target) {
    done();
    return;
  }
  const prepending = anchor && anchor !== pages.firstElementChild;
  const waitUntil = prepending ? anchor : target;
  // Observe actual frames so a throttled tab cannot release the highlight
  // between scroll events. A no-op scroll never dispatches scrollend.
  let frame: number;
  let previousY: number;
  let stillFrames = 0;
  const checkPosition = () => {
    const y = window.scrollY;
    stillFrames = y === previousY ? stillFrames + 1 : 0;
    previousY = y;
    if (stillFrames >= 3) done();
    else frame = requestAnimationFrame(checkPosition);
  };
  const observer = new MutationObserver(start);
  function start() {
    // When navigating above a deep link, keep the old page stationary
    // while new pages are inserted and their skeletons resolve above it.
    if (prepending) {
      const delta = settingsHeadingTop(anchor) - top;
      if (Math.abs(delta) >= 1)
        window.scrollBy({ top: delta, behavior: "instant" });
    }
    for (const section of pages.children) {
      if (section.querySelector("[data-settings-loading]")) return;
      if (section === waitUntil) break;
    }
    observer.disconnect();
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)")
      .matches
      ? "instant"
      : "smooth";
    if (target) revealPage(target, behavior);
    frame = requestAnimationFrame(checkPosition);
  }
  observer.observe(pages, { childList: true, subtree: true });
  start();
  window.addEventListener("wheel", done, { passive: true });
  window.addEventListener("touchstart", done, { passive: true });
  window.addEventListener("popstate", done);
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    window.removeEventListener("wheel", done);
    window.removeEventListener("touchstart", done);
    window.removeEventListener("popstate", done);
  };
};

/** Keeps the active link and public URL in sync without replacing the scroll list. */
export const useVisibleSettingsPage = (
  pathname: string,
  isSearching: boolean,
) => {
  const router = useRouter();

  // On Back or refresh the old scroll offset belongs to a longer list.
  // Reopen the visible section directly when rebuilding that list.
  React.useLayoutEffect(() => {
    const location = router.latestLocation;
    if (location.pathname !== pathname) return;
    const target =
      location.maskedLocation?.pathname ??
      ("settingsScrollTarget" in location.state
        ? location.state.settingsScrollTarget
        : undefined);
    if (typeof target !== "string" || !activeSettingsNavKey(target)) {
      // The restored offset can include pages that have yet to mount above
      // this one. Start from the direct link, preserving search-result anchors.
      if (!location.hash) window.scrollTo({ top: 0, behavior: "instant" });
      return;
    }
    void router.navigate({ to: target, replace: true, viewTransition: false });
  }, [pathname, router]);

  const pagesRef = React.useRef<HTMLDivElement>(null);
  const readVisiblePath = React.useCallback(() => {
    const pages = pagesRef.current;
    if (!pages || isSearching) return pathname;
    // A tall viewport can fit the whole Account status section above 30%.
    const line = Math.min(240, Math.max(144, window.innerHeight * 0.3));
    const sections = pages.querySelectorAll<HTMLElement>(
      "[data-settings-page]",
    );
    let active = sections[0]?.dataset.settingsPage ?? pathname;
    for (const section of sections) {
      if (section.getBoundingClientRect().top > line) break;
      active = section.dataset.settingsPage ?? pathname;
    }
    return active;
  }, [isSearching, pathname]);

  // Back and Forward restore a pixel offset. Pages inserted above a direct
  // link can make that offset point to a different section now.
  React.useEffect(() => {
    let frame: number;
    const onPop = () => {
      frame = requestAnimationFrame(() => {
        const location = router.latestLocation;
        if (location.pathname !== pathname || location.hash) return;
        const path = (location.maskedLocation ?? location).pathname;
        if (path === readVisiblePath()) return;
        const pages = pagesRef.current;
        const section = pages?.querySelector<HTMLElement>(
          `[data-settings-page="${path}"]`,
        );
        if (section) revealPage(section, "instant");
      });
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      cancelAnimationFrame(frame);
    };
  }, [pathname, readVisiblePath, router]);

  const commitPath = React.useCallback(
    (visible: string, replace: boolean) => {
      const location = router.latestLocation;
      if (
        location.pathname !== pathname ||
        router.state.resolvedLocation?.pathname !== pathname
      )
        return;
      if ((location.maskedLocation ?? location).pathname === visible) return;

      // Mask the starting route so the outlet and appended settings stay
      // mounted. A shared link or reload opens the visible page directly.
      const next = router.buildLocation({
        to: pathname,
        search: true,
        mask:
          visible === pathname
            ? undefined
            : {
                to: visible,
                unmaskOnReload: true,
                state: previous => ({
                  ...previous,
                  settingsScrollTarget: visible,
                }),
              },
        // Distinguish replacements of the same underlying route.
        state: previous => ({ ...previous, settingsSection: visible }),
      });
      // The router re-parses the underlying href from the history entry.
      // Include the public locale prefix so its input rewrite keeps it.
      void router.commitLocation({
        ...next,
        href: next.maskedLocation ? next.publicHref : next.href,
        hashScrollIntoView: false,
        replace,
        resetScroll: false,
        viewTransition: false,
      });
    },
    [pathname, router],
  );

  const [request, setRequest] = React.useState<null | ScrollRequest>(null);
  const scrollToPage = (path: string) => {
    const anchor = pagesRef.current?.firstElementChild ?? null;
    setRequest({ path, anchor, top: anchor ? settingsHeadingTop(anchor) : 0 });
    commitPath(path, false);
  };

  if (isSearching && request) setRequest(null);

  React.useLayoutEffect(() => {
    const pages = pagesRef.current;
    if (!request || !pages) return;
    return scrollToSection(pages, request, () => setRequest(null));
  }, [request]);

  const subscribe = React.useCallback(
    (notify: () => void) => {
      const pages = pagesRef.current;
      if (!pages || isSearching || request) return () => {};
      const update = () => {
        notify();
        commitPath(readVisiblePath(), true);
      };
      const observer = new ResizeObserver(update);
      observer.observe(pages);
      window.addEventListener("scroll", update, { passive: true });
      window.addEventListener("resize", update);
      return () => {
        observer.disconnect();
        window.removeEventListener("scroll", update);
        window.removeEventListener("resize", update);
      };
    },
    [commitPath, isSearching, readVisiblePath, request],
  );

  const visiblePath = React.useSyncExternalStore(
    subscribe,
    readVisiblePath,
    () => pathname,
  );

  return {
    pagesRef,
    scrollToPage,
    target: request?.path,
    visiblePath: request?.path ?? visiblePath,
  };
};
