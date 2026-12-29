import { useNavigate } from "@tanstack/react-router";
import React from "react";

import { ScrollSpyToc, type TableOfContentsHeading } from "./ui/scroll-spy-toc";

export type { TableOfContentsHeading } from "./ui/scroll-spy-toc";

const READING_TOP = 96;
const READING_BOTTOM = 0.5;

const INITIAL_RANGE = "0:0";

const visibleRange = (
  headings: readonly TableOfContentsHeading[],
): null | string => {
  const elements = headings.map(heading => document.getElementById(heading.id));
  if (!elements.every((element): element is HTMLElement => element !== null)) {
    return null;
  }
  const first = elements[0];
  if (!first) return null;

  const tops = elements.map(element => element.getBoundingClientRect().top);
  const bodyEnd =
    first.closest(".tiptap")?.getBoundingClientRect().bottom ??
    Number.POSITIVE_INFINITY;
  const viewBottom = window.innerHeight * READING_BOTTOM;
  let from = -1;
  let to = -1;

  tops.forEach((top, index) => {
    const start = index === 0 ? Number.NEGATIVE_INFINITY : top;
    const end = tops[index + 1] ?? bodyEnd;
    if (start < viewBottom && end > READING_TOP) {
      if (from === -1) from = index;
      to = index;
    }
  });

  const last = headings.length - 1;

  return from === -1 ? `${last}:${last}` : `${from}:${to}`;
};

const subscribeToScroll = (notify: () => void) => {
  let frame = 0;
  const schedule = () => {
    if (!frame) {
      frame = requestAnimationFrame(() => {
        frame = 0;
        notify();
      });
    }
  };

  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);

  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener("scroll", schedule);
    window.removeEventListener("resize", schedule);
  };
};

const useVisibleSections = (headings: readonly TableOfContentsHeading[]) => {
  const range = React.useSyncExternalStore(
    subscribeToScroll,
    () => visibleRange(headings) ?? INITIAL_RANGE,
    () => INITIAL_RANGE,
  );
  const [from = 0, to = 0] = range.split(":").map(Number);

  return [from, to] as const;
};

type Navigate = ReturnType<typeof useNavigate>;

/** The URL hash without `#`, decoded; a malformed escape (`#%E0`) stays as typed. */
const currentHash = () => {
  const hash = window.location.hash.slice(1);
  try {
    return decodeURIComponent(hash);
  } catch {
    return hash;
  }
};

/*
 * The hash goes through the router: it patches `history.replaceState` and
 * answers any URL change with its own (instant) hash scroll, which would cut
 * a native smooth scroll off after one frame. Handing it the scroll options
 * makes that one scroll the smooth one.
 */
const scrollToHeading = (
  event: React.MouseEvent<HTMLAnchorElement>,
  id: string,
  navigate: Navigate,
) => {
  const target = document.getElementById(id);
  if (!target) return;

  event.preventDefault();
  const behavior: ScrollBehavior = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches
    ? "auto"
    : "smooth";
  // The page may re-render its headings on navigation: focus the live one.
  const focus = () => {
    document.getElementById(id)?.focus({ preventScroll: true });
  };

  // Same hash: the router sees no change and does not scroll.
  if (currentHash() === id) {
    target.scrollIntoView({ behavior, block: "start" });
    focus();

    return;
  }

  void navigate({
    hash: id,
    hashScrollIntoView: { behavior, block: "start" },
    params: true,
    replace: true,
    search: true,
    to: ".",
  }).then(focus);
};

/**
 * "On this page" list for a long text: a line track beside the links that
 * lights the sections currently in the reading band as the page scrolls, and
 * smooth-scrolls to a heading on click through the router (which also writes
 * the URL hash), so it must render inside a TanStack Router. Every heading
 * id must exist in the document; the text is expected inside `.tiptap`
 * (`RichTextContent`), whose bottom ends the last section.
 *
 * @example
 * <nav aria-label={t("on_this_page")}>
 *   <TableOfContents headings={[{ id: "intro", level: 2, title: "Intro" }]} />
 * </nav>
 */
export const TableOfContents = ({
  headings,
}: {
  headings: readonly TableOfContentsHeading[];
}) => {
  const [from, to] = useVisibleSections(headings);
  const navigate = useNavigate();

  return (
    <ScrollSpyToc
      headings={headings}
      activeId={headings[from]?.id}
      lastActiveId={headings[to]?.id}
      onNavigate={(event, id) => scrollToHeading(event, id, navigate)}
    />
  );
};
