import {
  ArrowClockwiseIcon,
  AtIcon,
  BellIcon,
  BellSlashIcon,
  ChecksIcon,
} from "@phosphor-icons/react/ssr";
import { useVirtualizer } from "@tanstack/react-virtual";
import { cn } from "cn";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import React from "react";
import { useFormatter, useNow, useTranslations } from "use-intl";

import { MotionFeatures } from "@/components/motion-features";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { glideSidebarIndicators } from "@/components/ui/sidebar-glide";
import { Skeleton } from "@/components/ui/skeleton";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { LoadErrorEmpty } from "@/views/error/load-error";

import type { NotificationFeedRow } from "./notification-days";
import type { NotificationItemProps } from "./notification-item";
import type {
  NotificationItemView,
  NotificationsFeedFilter,
} from "./notifications-query";

import { buildNotificationFeedRows, localDayKey } from "./notification-days";
import { NotificationItem } from "./notification-item";
import { EMPTY_MOTION, notificationRowMotion } from "./notification-row-motion";

const ROW_ESTIMATE_PX = 72;
const DAY_HEADER_ESTIMATE_PX = 32;
const INITIAL_RECT = { height: 448, width: 384 };
const LOAD_MORE_THRESHOLD = 4;
const ROW_MOTION_WINDOW_MS = 400;
const EASE_OUT = [0.22, 1, 0.36, 1] as const;
const EASE_IN = [0.4, 0, 1, 1] as const;
const ROW_TRANSITION = {
  layout: { type: "spring", duration: 0.35, bounce: 0, delay: 0.06 },
  opacity: { duration: 0.25, ease: EASE_OUT },
} as const;
const ROW_SETTLED_TRANSITION = {
  ...ROW_TRANSITION,
  layout: { duration: 0 },
} as const;
const ROW_REMOVED_EXIT = {
  opacity: 0,
  scale: 0.98,
  transition: { duration: 0.12, ease: EASE_IN },
};
const ROW_SCROLLED_AWAY_EXIT = { transition: { duration: 0 } };

const rowExitVariants = (id: number | undefined) => ({
  exit: (removed: ReadonlySet<number>) =>
    id !== undefined && removed.has(id)
      ? ROW_REMOVED_EXIT
      : ROW_SCROLLED_AWAY_EXIT,
});

const useRowMotion = (ids: readonly number[]) => {
  const [previousIds, setPreviousIds] = React.useState(ids);
  const [motion, setMotion] = React.useState(EMPTY_MOTION);

  if (previousIds !== ids) {
    setPreviousIds(ids);
    setMotion(notificationRowMotion(previousIds, ids));
  }

  React.useEffect(() => {
    if (motion === EMPTY_MOTION) return;
    const timeout = window.setTimeout(() => {
      setMotion(EMPTY_MOTION);
    }, ROW_MOTION_WINDOW_MS);

    return () => {
      window.clearTimeout(timeout);
    };
  }, [motion]);

  return motion;
};

export interface NotificationsFeedState {
  fetchNextPage: () => void;
  forbidden?: boolean;
  hasNextPage: boolean;
  isError: boolean;
  isFetching: boolean;
  isFetchingNextPage: boolean;
  isFetchNextPageError: boolean;
  isPending: boolean;
  items: NotificationItemView[];
  refetch: () => void;
}

const RowSkeleton = () => (
  <div aria-hidden className="flex items-start gap-3 p-2">
    <Skeleton className="size-9 rounded-full" />
    <div className="flex flex-1 flex-col gap-2 pt-1">
      <Skeleton className="h-4 w-4/5" />
      <Skeleton className="h-3 w-1/4" />
    </div>
  </div>
);

const EMPTY_ICONS: Record<NotificationsFeedFilter, React.ReactNode> = {
  all: <BellIcon aria-hidden="true" weight="duotone" />,
  mentions: <AtIcon aria-hidden="true" weight="duotone" />,
  unread: <ChecksIcon aria-hidden="true" />,
};

const DayHeader = ({ date, isFirst }: { date: Date; isFirst: boolean }) => {
  const t = useTranslations("core.global.notifications");
  const format = useFormatter();
  const now = useNow({ updateInterval: 60000 });
  const day = localDayKey(date);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  let label: string;
  if (day === localDayKey(now)) {
    label = t("day.today");
  } else if (day === localDayKey(yesterday)) {
    label = t("day.yesterday");
  } else {
    label = format.dateTime(date, {
      day: "numeric",
      month: "long",
      weekday: "long",
      year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
    });
  }

  return (
    <div
      className={cn(
        "text-muted-foreground flex items-center gap-2 px-2 pb-1.5 text-xs font-medium",
        isFirst ? "pt-1" : "pt-3",
      )}
    >
      <span className="min-w-0 wrap-anywhere first-letter:uppercase">
        {label}
      </span>
      <span aria-hidden className="bg-border h-px flex-1" />
    </div>
  );
};

const LoadMoreRow = ({ feed }: { feed: NotificationsFeedState }) => {
  const t = useTranslations("core.global.notifications");

  if (!feed.isFetchNextPageError) return <RowSkeleton />;

  return (
    <div
      className="flex flex-wrap items-center justify-between gap-2 p-2"
      role="alert"
    >
      <span className="text-muted-foreground text-sm leading-relaxed">
        {t("load_more_error")}
      </span>
      <Button
        isLoading={feed.isFetchingNextPage}
        onClick={feed.fetchNextPage}
        size="sm"
        variant="outline"
      >
        <ArrowClockwiseIcon aria-hidden="true" />
        {t("retry")}
      </Button>
    </div>
  );
};

const useLoadMore = (
  feed: NotificationsFeedState,
  lastIndex: number,
  rowCount: number,
) => {
  const { fetchNextPage, hasNextPage, isFetchNextPageError } = feed;

  const shouldLoadMore =
    lastIndex >= rowCount - LOAD_MORE_THRESHOLD &&
    hasNextPage &&
    !feed.isFetching &&
    !feed.isFetchingNextPage &&
    !feed.isError &&
    !feed.forbidden &&
    !isFetchNextPageError;

  // Not an event: the rendered range also reaches the end without a scroll
  // (a short first page, rows removed), so this follows the virtualizer.
  React.useEffect(() => {
    if (shouldLoadMore) fetchNextPage();
  }, [fetchNextPage, shouldLoadMore]);
};

const FeedPlaceholder = ({
  className,
  feed,
  filter,
}: {
  className?: string;
  feed: NotificationsFeedState;
  filter: NotificationsFeedFilter;
}) => {
  const t = useTranslations("core.global.notifications");
  const tErrors = useTranslations("core.global.errors");

  if (feed.isPending) {
    return (
      <div aria-busy className={cn("overflow-hidden p-1.5", className)}>
        <span className="sr-only" role="status">
          {t("loading")}
        </span>
        {Array.from({ length: 6 }, (_, index) => (
          <RowSkeleton key={index} />
        ))}
      </div>
    );
  }

  if (feed.forbidden || feed.isError) {
    return (
      <LoadErrorEmpty
        className={cn("p-6", className)}
        description={
          feed.forbidden ? tErrors("403.desc") : t("load_error.desc")
        }
        icon={<BellSlashIcon aria-hidden="true" weight="duotone" />}
        retry={
          feed.forbidden
            ? undefined
            : {
                isLoading: feed.isFetching,
                label: t("retry"),
                onClick: feed.refetch,
                size: "sm",
              }
        }
        title={t("load_error.title")}
      />
    );
  }

  return (
    <Empty className={cn("p-6", className)}>
      <EmptyHeader>
        <EmptyMedia variant="icon">{EMPTY_ICONS[filter]}</EmptyMedia>
        <EmptyTitle>{t(`empty.${filter}.title`)}</EmptyTitle>
        <EmptyDescription>{t(`empty.${filter}.desc`)}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
};

/**
 * The bell dropdown's notification list: virtualized rows that load the next
 * page as the end scrolls into view, with skeleton, empty (per filter) and
 * error states.
 */
export const NotificationsFeed = ({
  className,
  feed,
  filter,
  label,
  ...itemActions
}: Omit<NotificationItemProps, "item"> & {
  className?: string;
  feed: NotificationsFeedState;
  filter: NotificationsFeedFilter;
  label: string;
}) => {
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const attachScrollArea = React.useCallback((node: HTMLDivElement | null) => {
    scrollRef.current = node;
    if (!node) return;
    const stopGlide = glideSidebarIndicators(node);

    return () => {
      stopGlide();
      scrollRef.current = null;
    };
  }, []);
  const { items } = feed;
  const ids = React.useMemo(() => items.map(item => item.id), [items]);
  const rows = React.useMemo(() => buildNotificationFeedRows(items), [items]);
  const rowMotion = useRowMotion(ids);
  const shouldReduceMotion = useReducedMotion();
  const hasLoadMoreRow = feed.hasNextPage || feed.isFetchNextPageError;

  // React Compiler skips this component; nothing memoized reads the virtualizer.
  // oxlint-disable-next-line react/incompatible-library
  const virtualizer = useVirtualizer({
    count: rows.length + (hasLoadMoreRow ? 1 : 0),
    estimateSize: index =>
      rows.at(index)?.kind === "day" ? DAY_HEADER_ESTIMATE_PX : ROW_ESTIMATE_PX,
    getItemKey: index => rows.at(index)?.key ?? "load-more",
    getScrollElement: () => scrollRef.current,
    initialRect: INITIAL_RECT,
    overscan: 6,
  });

  const virtualItems = virtualizer.getVirtualItems();
  const lastIndex = virtualItems.at(-1)?.index ?? -1;
  useLoadMore(feed, lastIndex, rows.length);

  if (feed.isPending || feed.forbidden || items.length === 0) {
    return (
      <FeedPlaceholder className={className} feed={feed} filter={filter} />
    );
  }

  const renderRow = (row: NotificationFeedRow | undefined, index: number) => {
    if (!row) return <LoadMoreRow feed={feed} />;
    if (row.kind === "day") {
      return <DayHeader date={row.date} isFirst={index === 0} />;
    }

    return <NotificationItem item={row.item} {...itemActions} />;
  };

  return (
    <div
      aria-busy={feed.isFetching}
      className={cn(
        "group/feed relative overflow-y-auto overscroll-contain p-1.5",
        className,
      )}
      ref={attachScrollArea}
    >
      <span
        aria-hidden
        className="bg-accent/70 ease-fluid pointer-events-none absolute top-0 left-0 rounded-md opacity-0 transition-[translate,width,height,opacity,scale] duration-200 data-hidden:duration-150 motion-safe:data-pressed:scale-98 motion-reduce:transition-opacity"
        data-sidebar="hover-indicator"
      />
      <span
        aria-hidden
        className="pointer-events-none absolute top-0 left-0 opacity-0"
        data-sidebar="active-indicator"
      />
      <MotionFeatures withLayoutAndDrag>
        <ul
          aria-label={label}
          className="relative w-full"
          style={{ height: virtualizer.getTotalSize() }}
        >
          {shouldReduceMotion
            ? virtualItems.map(virtualItem => {
                const row = rows.at(virtualItem.index);

                return (
                  <li
                    className="absolute left-0 w-full"
                    data-index={virtualItem.index}
                    key={virtualItem.key}
                    ref={virtualizer.measureElement}
                    style={{ top: virtualItem.start }}
                  >
                    {renderRow(row, virtualItem.index)}
                  </li>
                );
              })
            : null}
          {shouldReduceMotion ? null : (
            <AnimatePresence custom={rowMotion.removed} initial={false}>
              {virtualItems.map(virtualItem => {
                const row = rows.at(virtualItem.index);

                return (
                  <m.li
                    animate={{ opacity: 1 }}
                    className="absolute left-0 w-full"
                    data-index={virtualItem.index}
                    exit="exit"
                    initial={
                      row?.kind === "item" && rowMotion.entering.has(row.key)
                        ? { opacity: 0 }
                        : false
                    }
                    key={virtualItem.key}
                    layout="position"
                    ref={virtualizer.measureElement}
                    style={{ top: virtualItem.start }}
                    transition={
                      rowMotion.isShifting
                        ? ROW_TRANSITION
                        : ROW_SETTLED_TRANSITION
                    }
                    variants={rowExitVariants(
                      row?.kind === "item" ? row.key : undefined,
                    )}
                  >
                    {renderRow(row, virtualItem.index)}
                  </m.li>
                );
              })}
            </AnimatePresence>
          )}
        </ul>
      </MotionFeatures>
    </div>
  );
};
