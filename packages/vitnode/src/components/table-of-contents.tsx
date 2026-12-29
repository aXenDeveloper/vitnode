import { useNavigate } from "@tanstack/react-router";
import { cn } from "cn";
import React from "react";

/** One entry of a {@link TableOfContents}: an element id on the page and its title. */
export interface TableOfContentsHeading {
  /** The heading element's `id`; the link scrolls to it. */
  id: string;
  /** `3` is indented under the `2` before it. */
  level: 2 | 3;
  title: string;
}

const READING_TOP = 96;
const READING_BOTTOM = 0.5;

const lineX = (level: TableOfContentsHeading["level"]) =>
  level === 3 ? 20.5 : 8.5;
const textInset = (level: TableOfContentsHeading["level"]) =>
  level === 3 ? 32 : 20;

interface Track {
  d: string;
  height: number;
  spans: [number, number][];
  width: number;
}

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
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.altKey ||
    event.shiftKey
  )
    return;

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
  const listRef = React.useRef<HTMLDivElement>(null);
  const [track, setTrack] = React.useState<null | Track>(null);
  const [from, to] = useVisibleSections(headings);
  const navigate = useNavigate();

  React.useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;

    const draw = () => {
      if (list.clientHeight === 0) return;
      let d = "";
      let width = 0;
      let height = 0;
      let previous: null | { bottom: number; x: number } = null;
      const spans: Track["spans"] = [];

      for (const link of list.querySelectorAll<HTMLAnchorElement>(
        "a[data-level]",
      )) {
        const styles = getComputedStyle(link);
        const x = lineX(link.dataset.level === "3" ? 3 : 2);
        const top = link.offsetTop + Number.parseFloat(styles.paddingTop);
        const bottom =
          link.offsetTop +
          link.clientHeight -
          Number.parseFloat(styles.paddingBottom);

        d += previous
          ? ` L${previous.x} ${previous.bottom} L${x} ${top} L${x} ${bottom}`
          : `M${x} ${top} L${x} ${bottom}`;
        spans.push([top, bottom]);
        width = Math.max(width, x + 8);
        height = Math.max(height, bottom);
        previous = { bottom, x };
      }

      setTrack({ d, height, spans, width });
    };

    const observer = new ResizeObserver(draw);
    observer.observe(list);
    draw();

    return () => {
      observer.disconnect();
    };
  }, [headings]);

  const clipTop = track?.spans[from]?.[0] ?? 0;
  const clipBottom = track?.spans[to]?.[1] ?? 0;

  return (
    <div className="relative" ref={listRef}>
      {track ? (
        <>
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute inset-s-0 top-0 rtl:-scale-x-100"
            fill="none"
            height={track.height}
            viewBox={`0 0 ${track.width} ${track.height}`}
            width={track.width}
          >
            <path
              className="stroke-foreground/15"
              d={track.d}
              strokeWidth="1"
            />
          </svg>
          <svg
            aria-hidden="true"
            className="ease-fluid pointer-events-none absolute inset-s-0 top-0 transition-[clip-path] duration-200 motion-reduce:transition-none rtl:-scale-x-100"
            fill="none"
            height={track.height}
            style={{
              clipPath: `inset(${clipTop}px 0 ${track.height - clipBottom}px 0)`,
            }}
            viewBox={`0 0 ${track.width} ${track.height}`}
            width={track.width}
          >
            <path className="stroke-primary" d={track.d} strokeWidth="1" />
          </svg>
        </>
      ) : null}
      <ol className="flex flex-col">
        {headings.map((heading, index) => (
          <li key={heading.id}>
            <a
              aria-current={index === from ? "location" : undefined}
              className={cn(
                "focus-visible:outline-ring flex items-center rounded-sm py-1.5 text-sm leading-snug wrap-anywhere transition-colors duration-150 hover:underline focus-visible:outline-2 focus-visible:-outline-offset-2 pointer-coarse:min-h-11 motion-reduce:transition-none",
                index === 0 && "pt-0",
                index === headings.length - 1 && "pb-0",
                index >= from && index <= to
                  ? "text-primary"
                  : "text-muted-foreground hover:text-foreground",
              )}
              data-level={heading.level}
              href={`#${heading.id}`}
              onClick={event => {
                scrollToHeading(event, heading.id, navigate);
              }}
              style={{ paddingInlineStart: textInset(heading.level) }}
            >
              {heading.title}
            </a>
          </li>
        ))}
      </ol>
    </div>
  );
};
