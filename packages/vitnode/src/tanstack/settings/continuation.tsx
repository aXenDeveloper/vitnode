import React from "react";

import type { SettingsNavItem } from "@/views/auth/settings/settings-nav";

import {
  groupSettingsNavItems,
  isSettingsNavItemActive,
} from "@/views/auth/settings/settings-nav";
import {
  InlineSettingsPage,
  settingsHeadingTop,
} from "@/views/auth/settings/settings-page-heading";

import { NextSettingsPage } from "./next-page";

// Mount edge observers only after the current page settles. A skeleton
// should never trigger a chain of requests for every remaining page.
const LoadAdjacent = ({
  onReach,
}: {
  onReach: (marker: HTMLDivElement) => void;
}) => {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const target = ref.current;
    if (!target || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        observer.disconnect();
        onReach(target);
      },
      { rootMargin: "640px 0px 320px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [onReach]);
  return <div aria-hidden className="h-0" ref={ref} />;
};

// Keep the section the reader was viewing in place while the page above
// it mounts and its skeleton resolves. Use document coordinates so scrolling
// during the request is preserved.
const documentTop = (page: Element) =>
  settingsHeadingTop(page) + window.scrollY;

const usePrependAnchor = (first: string) => {
  const anchor = React.useRef<null | { page: Element; top: number }>(null);
  React.useLayoutEffect(() => {
    const saved = anchor.current;
    if (!saved) return;
    anchor.current = null;
    const { page } = saved;
    const previous = page.previousElementSibling;
    if (!previous) return;

    let top = saved.top;
    const adjust = () => {
      const current = documentTop(page);
      const delta = current - top;
      top = current;
      if (Math.abs(delta) >= 1)
        window.scrollBy({ top: delta, behavior: "instant" });
    };
    adjust();
    if (!previous.querySelector("[data-settings-loading]")) return;
    const observer = new MutationObserver(() => {
      if (previous.querySelector("[data-settings-loading]")) return;
      observer.disconnect();
      // A fast swipe may already have reached the new heading.
      if (page.getClientRects().length && settingsHeadingTop(previous) < 0)
        adjust();
    });
    observer.observe(previous, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [first]);

  return (marker: HTMLDivElement) => {
    const page = marker.closest("[data-settings-page]");
    if (page) anchor.current = { page, top: documentTop(page) };
  };
};

export const SettingsContinuation = ({
  children,
  items,
  pathname,
  target,
  userId,
}: {
  children: React.ReactNode;
  items: readonly SettingsNavItem[];
  pathname: string;
  target?: string;
  userId: number;
}) => {
  const ordered = groupSettingsNavItems(items).flatMap(group => group.items);
  const indexOf = (href: string) =>
    ordered.findIndex(item => isSettingsNavItemActive(item, href));
  const start = indexOf(pathname);
  // Keep the entire visited range mounted, including pages above a direct link.
  const [range, setRange] = React.useState({ first: pathname, last: pathname });
  // Optional entries such as AI usage can appear after the initial render.
  const from = indexOf(range.first);
  const first = from < 0 ? start : from;
  const last = Math.max(start, indexOf(range.last));
  const destination = ordered.findIndex(item => item.href === target);
  if (target && destination >= 0) {
    if (destination < first) setRange({ ...range, first: target });
    else if (destination > last) setRange({ ...range, last: target });
  }
  const saveAnchor = usePrependAnchor(range.first);
  const previousHref = ordered[first - 1]?.href;
  const prepend = (marker: HTMLDivElement) => {
    if (!previousHref) return;
    saveAnchor(marker);
    setRange(current => ({ ...current, first: previousHref }));
  };
  const nextHref = ordered[last + 1]?.href;
  const advance = () => {
    if (nextHref) setRange(current => ({ ...current, last: nextHref }));
  };
  const enabled = start >= 0;

  React.useEffect(() => {
    if (!enabled) return;
    // A fast swipe can reach the site footer while the next page is loading.
    // Anchoring to that footer would skip every page inserted above it.
    const { style } = document.documentElement;
    const previous = style.overflowAnchor;
    style.overflowAnchor = "none";
    return () => {
      style.overflowAnchor = previous;
    };
  }, [enabled]);

  if (!enabled) return <>{children}</>;
  const earlier =
    previousHref && !target ? <LoadAdjacent onReach={prepend} /> : null;
  const more = nextHref ? <LoadAdjacent onReach={advance} /> : null;
  return ordered.slice(first, last + 1).map((item, index) => {
    const previous = index === 0 ? earlier : null;
    const next = index + first === last ? more : null;
    const primary = index + first === start;
    // Give a short tail room to align below the sticky header even before
    // the observer has appended the following page.
    return (
      <section
        className={
          index === 0
            ? "min-w-0"
            : "min-w-0 scroll-mt-32 border-t pt-8 last:min-h-[calc(100svh-8rem)] md:scroll-mt-20 md:last:min-h-[calc(100svh-5rem)]"
        }
        data-settings-page={item.href}
        key={item.key}
      >
        <InlineSettingsPage value={index > 0}>
          {primary ? (
            <>
              {previous}
              <div className="flex min-w-0 flex-col gap-5">{children}</div>
              {next}
            </>
          ) : (
            <NextSettingsPage before={previous} page={item.key} userId={userId}>
              {next}
            </NextSettingsPage>
          )}
        </InlineSettingsPage>
      </section>
    );
  });
};
