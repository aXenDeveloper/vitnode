import { cn } from "cn";
import React from "react";

/** One entry of a {@link ScrollSpyToc}: an element id on the page and its title. */
export interface TableOfContentsHeading {
  /** The heading element's `id`; the link scrolls to it. */
  id: string;
  /** `3` is indented under the `2` before it. */
  level: 2 | 3;
  title: string;
}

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

/** Render the sections selected by the reader or a TOC provider. */
export const ScrollSpyToc = ({
  headings,
  activeId,
  lastActiveId,
  onNavigate,
}: {
  headings: readonly TableOfContentsHeading[];
  activeId?: string | null;
  lastActiveId?: string;
  onNavigate?: (event: React.MouseEvent<HTMLAnchorElement>, id: string) => void;
}) => {
  const from = headings.findIndex(heading => heading.id === activeId);
  const to =
    from < 0 || !lastActiveId
      ? from
      : Math.max(
          from,
          headings.findIndex(heading => heading.id === lastActiveId),
        );
  const listRef = React.useRef<HTMLDivElement>(null);
  const [track, setTrack] = React.useState<null | Track>(null);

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

  if (!headings.length) return null;

  const clipTop = track?.spans[from]?.[0] ?? 0;
  const clipBottom = track?.spans[to]?.[1] ?? 0;

  return (
    <div className="relative" ref={listRef} data-slot="scroll-spy-toc">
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
                "block py-1.5 text-sm leading-snug wrap-anywhere transition-colors duration-150",
                index === 0 && "pt-0",
                index === headings.length - 1 && "pb-0",
                index >= from && index <= to
                  ? "text-primary"
                  : "text-muted-foreground hover:text-foreground",
              )}
              data-level={heading.level}
              href={`#${heading.id}`}
              onClick={event => {
                onNavigate?.(event, heading.id);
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
