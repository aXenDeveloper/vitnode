import type { Range } from "@tanstack/react-virtual";

import { ArrowDownIcon, WarningCircleIcon } from "@phosphor-icons/react/ssr";
import { defaultRangeExtractor, useVirtualizer } from "@tanstack/react-virtual";
import { Button } from "@vitnode/core/components/ui/button";
import { Spinner } from "@vitnode/core/components/ui/spinner";
import { TooltipGroup } from "@vitnode/core/components/ui/tooltip";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import type { ThreadRow } from "./thread-rows";

import { FocusedRowContext } from "./focused-row";
import { useStableCallback } from "./use-stable-callback";

/** Close enough to the end to keep following new messages. */
const NEAR_END_PX = 96;
/** Rows this close to either edge start loading the next page. */
const LOAD_AHEAD_ROWS = 6;
const OVERSCAN = 6;
const HIGHLIGHT_MS = 1800;
/** How long a landing may correct itself while the rows around it get their real height. */
const LANDING_MS = 250;
/** How much of a message has to be on screen before it counts as read. */
const READ_PX = 40;

/**
 * The router puts every scrolled element of the last page back where it was,
 * finding it by this id, so one chat would open at another's position. In its
 * selector the backslash is an escape, so it never finds this list.
 */
const OWN_POSITION = String.raw`\:chat`;

const ESTIMATE: Record<ThreadRow["type"], number> = {
  day: 36,
  message: 56,
  outgoing: 56,
  start: 96,
  system: 32,
  unread: 44,
};

export interface MessageListHandle {
  focus: () => void;
  /** The highest message sequence with enough of it on screen, or `null`. */
  readThrough: () => null | number;
  /** The row at the top of the screen and how far it is scrolled past, or `null` at the newest message. */
  readingPlace: () => null | { key: string; offset: number };
  scrollToEnd: () => void;
  /** The rows on screen, without the ones mounted ahead of scrolling. */
  visibleRows: () => ThreadRow[];
}

export interface PageState {
  hasError: boolean;
  hasMore: boolean;
  isLoading: boolean;
  load: () => void;
}

/** Where to go, with a fresh object for every request, so a repeated jump runs again. */
export interface JumpTarget {
  /** The row to land on. */
  key: string;
  /** Marks the row briefly and moves keyboard focus to it. */
  isHighlighted: boolean;
  /** How far past the top of the row to land, when it is not highlighted. */
  offset: number;
}

const sequenceOf = (row: ThreadRow | undefined): null | number =>
  row?.type === "message" || row?.type === "system"
    ? row.message.sequence
    : null;

/**
 * The scrolling history: any number of messages, with only the rows near the
 * screen mounted. It stays at the end while someone reads there, and keeps the
 * same message in place when older ones load above or a row changes height.
 */
export const MessageList = ({
  after,
  before,
  footer,
  jump,
  label,
  newCount,
  onEndChange,
  onLatest,
  onViewChange,
  ref,
  renderRow,
  rows,
}: {
  after: PageState;
  before: PageState;
  /** Shares the line under the messages with the button to the newest one. */
  footer?: React.ReactNode;
  jump: JumpTarget | null;
  label: string;
  /** Messages from others below the screen that arrived since the reader left the end. */
  newCount: number;
  onEndChange: (isAtEnd: boolean) => void;
  /** Go to the newest message, loading it first when it is not in this window. */
  onLatest: () => void;
  /** Runs whenever what is on screen may have changed. */
  onViewChange: () => void;
  ref: React.Ref<MessageListHandle>;
  renderRow: (row: ThreadRow) => React.ReactNode;
  rows: readonly ThreadRow[];
}) => {
  const t = useTranslations("@vitnode/chats.thread");
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const [focusedKey, setFocusedKey] = React.useState<null | string>(null);
  // The message a member stopped at, whose buttons are Tab stops. Passing
  // through a link or reaction inside another one does not count.
  const [openKey, setOpenKey] = React.useState<null | string>(null);
  const [highlightedKey, setHighlightedKey] = React.useState<null | string>(
    null,
  );
  const [isAtEnd, setIsAtEnd] = React.useState(true);
  // Rows appended by loading the next page are not new: follow only once this
  // window already reached the end.
  const [follows, setFollows] = React.useState(!after.hasMore);
  React.useEffect(() => {
    setFollows(!after.hasMore);
  }, [after.hasMore]);

  const focusedIndex =
    focusedKey === null ? -1 : rows.findIndex(({ key }) => key === focusedKey);

  // oxlint-disable-next-line react/incompatible-library
  const virtualizer = useVirtualizer<HTMLDivElement, HTMLDivElement>({
    anchorTo: "end",
    count: rows.length,
    estimateSize: index => ESTIMATE[rows[index].type],
    followOnAppend: follows,
    getItemKey: index => rows[index].key,
    getScrollElement: () => scrollRef.current,
    overscan: OVERSCAN,
    paddingEnd: 4,
    paddingStart: 12,
    // A focused row stays mounted wherever it scrolls, so focus is never lost.
    rangeExtractor: (range: Range) => {
      const indexes = defaultRangeExtractor(range);
      if (focusedIndex === -1 || indexes.includes(focusedIndex)) return indexes;

      return [...indexes, focusedIndex].toSorted((a, b) => a - b);
    },
    scrollEndThreshold: NEAR_END_PX,
    // Lands inside the row, also after the rows above it got their real height.
    scrollPaddingStart: focusedKey === null ? -(jump?.offset ?? 0) : 0,
  });
  const items = virtualizer.getVirtualItems();

  const readThrough = useStableCallback((): null | number => {
    const element = scrollRef.current;
    if (!element || element.clientHeight === 0) return null;
    const bottom = element.scrollTop + element.clientHeight;
    for (const item of virtualizer.getVirtualItems().toReversed()) {
      const sequence = sequenceOf(rows[item.index]);
      if (sequence === null) continue;
      if (item.start + Math.min(item.size, READ_PX) <= bottom) return sequence;
    }

    return null;
  });

  const onScreen = () => {
    const element = scrollRef.current;
    if (!element || element.clientHeight === 0) return [];
    const top = element.scrollTop;
    const bottom = top + element.clientHeight;

    return virtualizer
      .getVirtualItems()
      .filter(item => item.end > top && item.start < bottom);
  };
  const visibleRows = useStableCallback(() =>
    onScreen().map(item => rows[item.index]),
  );
  const readingPlace = useStableCallback(() => {
    if (!after.hasMore && virtualizer.isAtEnd(NEAR_END_PX)) return null;
    const first = onScreen().find(item => rows[item.index].type === "message");
    if (!first) return null;

    return {
      key: rows[first.index].key,
      offset: Math.round((scrollRef.current?.scrollTop ?? 0) - first.start),
    };
  });

  const syncView = useStableCallback(() => {
    const element = scrollRef.current;
    // Without a height it is being closed or hidden, not read.
    if (!element || element.clientHeight === 0) return;
    // Read from the page: the virtualizer may hear of the same scroll later.
    const left =
      element.scrollHeight - element.scrollTop - element.clientHeight;
    const next = left <= NEAR_END_PX && !after.hasMore;
    if (next !== isAtEnd) {
      setIsAtEnd(next);
      onEndChange(next);
    }
    onViewChange();
  });

  const scrollToEnd = useStableCallback(() => {
    virtualizer.scrollToEnd();
  });

  React.useImperativeHandle(
    ref,
    () => ({
      focus: () => scrollRef.current?.focus({ preventScroll: true }),
      readingPlace,
      readThrough,
      scrollToEnd,
      visibleRows,
    }),
    [readingPlace, readThrough, scrollToEnd, visibleRows],
  );

  // The composer grows and phones open a keyboard: the end stays in view.
  const keepEnd = useStableCallback(() => {
    if (isAtEnd && !after.hasMore) virtualizer.scrollToEnd();
  });
  React.useEffect(() => {
    if (!scrollRef.current) return;
    let isFirst = true;
    const observer = new ResizeObserver(() => {
      // The first call only says what the size is: the list may be landing elsewhere.
      if (!isFirst) keepEnd();
      isFirst = false;
      syncView();
    });
    observer.observe(scrollRef.current);

    return () => {
      observer.disconnect();
    };
  }, [keepEnd, syncView]);

  // The first paint is already in place: at the end, or at the jump target.
  const isPlacedRef = React.useRef(false);
  React.useLayoutEffect(
    () => () => {
      // Mounting again, as development does, starts from the top again.
      isPlacedRef.current = false;
    },
    [],
  );
  React.useLayoutEffect(() => {
    if (isPlacedRef.current || rows.length === 0) return;
    isPlacedRef.current = true;
    if (!jump) virtualizer.scrollToEnd();
  }, [jump, rows.length, virtualizer]);

  // The virtualizer aims at a row number, which a page put above would shift.
  const [settledJump, setSettledJump] = React.useState<JumpTarget | null>(null);
  const isLanding = jump !== settledJump;
  React.useEffect(() => {
    const timer = setTimeout(() => {
      setSettledJump(jump);
    }, LANDING_MS);

    return () => {
      clearTimeout(timer);
    };
  }, [jump]);

  const land = useStableCallback((target: JumpTarget) => {
    const index = rows.findIndex(({ key }) => key === target.key);
    if (index === -1) return false;
    virtualizer.scrollToIndex(index, {
      align: target.isHighlighted ? "center" : "start",
    });

    return true;
  });
  React.useLayoutEffect(() => {
    if (!jump || !land(jump) || !jump.isHighlighted) return;
    setHighlightedKey(jump.key);
    setFocusedKey(jump.key);
    const frame = requestAnimationFrame(() => {
      scrollRef.current
        ?.querySelector<HTMLElement>(`[data-row="${CSS.escape(jump.key)}"]`)
        ?.focus({ preventScroll: true });
    });
    const timer = setTimeout(() => {
      setHighlightedKey(null);
    }, HIGHLIGHT_MS);

    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [jump, land]);

  const firstIndex = items[0]?.index ?? 0;
  const lastIndex = items.at(-1)?.index ?? 0;
  const loadBefore = useStableCallback(before.load);
  const loadAfter = useStableCallback(after.load);
  const wantsBefore =
    before.hasMore &&
    !isLanding &&
    !before.isLoading &&
    !before.hasError &&
    firstIndex <= LOAD_AHEAD_ROWS;
  const wantsAfter =
    after.hasMore &&
    !after.isLoading &&
    !after.hasError &&
    lastIndex >= rows.length - 1 - LOAD_AHEAD_ROWS;
  React.useEffect(() => {
    if (wantsBefore) loadBefore();
  }, [loadBefore, wantsBefore]);
  React.useEffect(() => {
    if (wantsAfter) loadAfter();
  }, [loadAfter, wantsAfter]);

  // Rows get their real height after they are mounted, which can end the list
  // here without any scrolling.
  const totalSize = virtualizer.getTotalSize();
  React.useEffect(() => {
    syncView();
  }, [firstIndex, lastIndex, rows, syncView, totalSize]);

  /** One Tab stop for the history: arrows walk its messages, Tab reaches the buttons of the one in focus. */
  const walk = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    const isOnRow = target.dataset.row !== undefined;
    if (
      (event.key !== "ArrowUp" && event.key !== "ArrowDown") ||
      event.defaultPrevented ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      (!isOnRow && target !== scrollRef.current)
    ) {
      return;
    }
    const step = event.key === "ArrowUp" ? -1 : 1;
    // From the list itself, start with the newest message on screen.
    let index = isOnRow
      ? focusedIndex + step
      : (onScreen().findLast(item => sequenceOf(rows[item.index]) !== null)
          ?.index ?? -1);
    while (rows[index] && sequenceOf(rows[index]) === null) index += step;
    const row = rows[index];
    if (!row) return;
    event.preventDefault();
    virtualizer.scrollToIndex(index, { align: "auto" });
    setFocusedKey(row.key);
    requestAnimationFrame(() => {
      scrollRef.current
        ?.querySelector<HTMLElement>(`[data-row="${CSS.escape(row.key)}"]`)
        ?.focus({ preventScroll: true });
    });
  };

  const showsPill = !isAtEnd || after.hasMore;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        aria-busy={before.isLoading || after.isLoading}
        aria-label={label}
        // Rows mount as they scroll into view, which a live log would read out.
        // New messages are announced on their own.
        aria-live="off"
        className="flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-contain focus-visible:-outline-offset-2"
        data-scroll-restoration-id={OWN_POSITION}
        onBlurCapture={() => {
          setFocusedKey(null);
        }}
        onFocusCapture={event => {
          const target = event.target as HTMLElement;
          const key =
            target.closest<HTMLElement>("[data-row]")?.dataset.row ?? null;
          setFocusedKey(key);
          setOpenKey(open =>
            target.dataset.row !== undefined || key === open ? key : null,
          );
        }}
        onKeyDown={walk}
        onScroll={syncView}
        ref={scrollRef}
        role="log"
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
      >
        <TooltipGroup>
          <div
            className="relative mt-auto w-full shrink-0"
            style={{ height: totalSize }}
          >
            {items.map(item => {
              const row = rows[item.index];

              return (
                <div
                  className={cn(
                    "absolute inset-x-0 px-3 -outline-offset-2 transition-colors duration-700 motion-reduce:transition-none",
                    highlightedKey === row.key && "bg-primary/10 duration-150",
                  )}
                  data-index={item.index}
                  data-row={row.key}
                  key={item.key}
                  ref={virtualizer.measureElement}
                  style={{ top: item.start }}
                  tabIndex={-1}
                >
                  <FocusedRowContext value={openKey === row.key}>
                    {renderRow(row)}
                  </FocusedRowContext>
                </div>
              );
            })}
          </div>
        </TooltipGroup>
      </div>

      {(before.isLoading || before.hasError) && (
        <div className="pointer-events-none absolute inset-x-0 top-2 flex justify-center">
          {before.hasError ? (
            <Button
              className="pointer-events-auto rounded-full shadow-lg"
              onClick={before.load}
              size="sm"
              variant="outline"
            >
              <WarningCircleIcon aria-hidden weight="duotone" />
              {t("history.retry")}
            </Button>
          ) : (
            <span
              className="bg-popover text-popover-foreground rounded-full border p-1.5 shadow-lg"
              role="status"
            >
              <Spinner aria-hidden className="size-4" />
              <span className="sr-only">{t("history.loading")}</span>
            </span>
          )}
        </div>
      )}

      {/* Its own line, so it never covers a message. */}
      <div className="flex h-7 shrink-0 items-center gap-3 px-3">
        <div className="min-w-0 flex-1">{footer}</div>
        <Button
          className="ease-fluid rounded-full opacity-0 transition-opacity duration-150 data-shown:opacity-100 data-shown:duration-200"
          data-shown={showsPill ? "" : undefined}
          inert={!showsPill}
          isLoading={after.isLoading && after.hasMore && newCount === 0}
          onClick={onLatest}
          size="xs"
          variant={newCount > 0 ? "secondary" : "outline"}
        >
          <ArrowDownIcon aria-hidden />
          {newCount > 0
            ? t("history.new_messages", { count: newCount })
            : t("history.latest")}
        </Button>
      </div>
    </div>
  );
};
