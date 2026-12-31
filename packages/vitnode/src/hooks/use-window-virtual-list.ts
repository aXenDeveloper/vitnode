import type { Range, VirtualItem, Virtualizer } from "@tanstack/react-virtual";

import {
  defaultRangeExtractor,
  useWindowVirtualizer,
} from "@tanstack/react-virtual";
import React from "react";

/** What the server and the first client render lay out: about one screen. */
const INITIAL_RECT = { height: 1080, width: 0 };

const NO_ROWS: readonly number[] = [];

/**
 * Where `ref`'s element starts on the page, kept up to date while content
 * above it (images, embeds) loads. `null` until measured in the browser.
 */
const useDocumentTop = (ref: React.RefObject<HTMLElement | null>) => {
  const [top, setTop] = React.useState<null | number>(null);

  React.useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => {
      setTop(element.getBoundingClientRect().top + window.scrollY);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);

    return () => {
      observer.disconnect();
    };
  }, [ref]);

  return top;
};

/**
 * A list in the page's own scroll (not a scroll box) that mounts only the rows
 * near the screen, for feeds and threads that grow to hundreds of rows. Rows
 * may have any height: each is measured once rendered.
 *
 * The server and the first client render have no layout to measure, so they
 * render the first screen of rows in the normal flow (style the list as a
 * `flex flex-col gap-*` column with the same `gap`); the HTML reads right
 * before hydration and both renders match. Once measured, rows are positioned
 * absolutely inside the list, which takes the full height of every row.
 *
 * Spread `listProps` on the list element and `rowProps(item)` on each row's
 * root element - it needs `ref`, `data-index` and `style` on that element.
 *
 * @example
 * ```tsx
 * const list = useWindowVirtualList<HTMLUListElement>({
 *   count: topics.length,
 *   estimateSize: () => 320,
 *   gap: 12,
 *   getItemKey: index => topics[index].id,
 * });
 *
 * <ul className="flex flex-col gap-3" {...list.listProps}>
 *   {list.items.map(item => (
 *     <li key={item.key} {...list.rowProps(item)}>
 *       {topics[item.index].title}
 *     </li>
 *   ))}
 * </ul>
 * ```
 */
export const useWindowVirtualList = <TList extends HTMLElement>({
  count,
  estimateSize,
  gap = 0,
  getItemKey,
  keepMounted = NO_ROWS,
  overscan = 4,
}: {
  count: number;
  /** A row's height in pixels before it is measured; err on the tall side. */
  estimateSize: (index: number) => number;
  /** Pixels between rows; match the list's `gap-*` class. */
  gap?: number;
  getItemKey: (index: number) => number | string;
  /**
   * A row, or several, to keep mounted wherever they are: the one a URL hash
   * points to, so `document.getElementById` can find it, or one with a form
   * open, so what was typed is not lost. `-1` keeps none.
   */
  keepMounted?: number | readonly number[];
  /** Rows mounted past each edge of the screen. Defaults to 4. */
  overscan?: number;
}) => {
  const listRef = React.useRef<TList>(null);
  const listTop = useDocumentTop(listRef);
  const virtualizerRef = React.useRef<null | Virtualizer<Window, Element>>(
    null,
  );

  // The virtualizer scrolls the window to the offset it rendered with when it
  // mounts. That is 0 during hydration, so the rows match the server's - which
  // would throw away the position the browser restored on a reload. Declared
  // before the virtualizer, so it runs before that mount effect.
  React.useLayoutEffect(() => {
    const virtualizer = virtualizerRef.current;
    if (virtualizer) virtualizer.scrollOffset = window.scrollY;
  }, []);

  // React Compiler skips this hook; nothing memoized reads the virtualizer.
  // oxlint-disable-next-line react/incompatible-library
  const virtualizer = useWindowVirtualizer({
    count,
    estimateSize,
    gap,
    getItemKey,
    initialOffset: 0,
    initialRect: INITIAL_RECT,
    overscan,
    rangeExtractor: (range: Range) => {
      const indexes = new Set(defaultRangeExtractor(range));
      const kept =
        typeof keepMounted === "number" ? [keepMounted] : keepMounted;
      for (const index of kept) {
        if (index >= 0 && index < count) indexes.add(index);
      }

      return [...indexes].toSorted((a, b) => a - b);
    },
    scrollMargin: listTop ?? 0,
  });
  // The hook keeps one instance for its life, so a replayed render writes the
  // same value. The layout effect above reads it on mount.
  // react-doctor-disable-next-line react-doctor/no-ref-current-in-render
  virtualizerRef.current = virtualizer;
  const isMeasured = listTop !== null;
  const scrollMargin = listTop ?? 0;

  return {
    /** Whether rows are positioned by the virtualizer yet. */
    isMeasured,
    /** The rows to render, in order. */
    items: virtualizer.getVirtualItems(),
    listProps: {
      ref: listRef,
      style: isMeasured
        ? {
            height: virtualizer.getTotalSize(),
            position: "relative" as const,
          }
        : undefined,
    },
    rowProps: (item: VirtualItem) => ({
      "data-index": item.index,
      ref: virtualizer.measureElement,
      style: isMeasured
        ? {
            insetInline: 0,
            position: "absolute" as const,
            top: item.start - scrollMargin,
          }
        : undefined,
    }),
    virtualizer,
  };
};
