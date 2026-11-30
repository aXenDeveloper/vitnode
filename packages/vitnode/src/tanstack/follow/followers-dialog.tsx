import { useInfiniteQuery } from "@tanstack/react-query";
import { useVirtualizer } from "@tanstack/react-virtual";
import { EyeOffIcon, RotateCwIcon, UsersIcon } from "lucide-react";
import React from "react";
import { useTranslations } from "use-intl";

import { Avatar } from "@/components/avatar";
import { DateFormat } from "@/components/date-format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { TooltipWithContent } from "@/components/ui/tooltip";
import { UserFormat } from "@/components/user-format";

import type { ContentFollowConfig, ContentFollowersPage } from "./query";

import {
  contentFollowersQueryOptions,
  ContentFollowRequestError,
} from "./query";

/** Every row is one line of name and one of date, so rows never re-measure. */
const ROW_PX = 56;
const SKELETON_ROWS = 3;
/** Start the next page this many rows before the end. */
const PREFETCH_ROWS = 8;
const INITIAL_RECT = { height: 448, width: 400 };

type Edge = ContentFollowersPage["edges"][number];

const RowSkeleton = () => (
  <div aria-hidden="true" className="flex h-14 items-center gap-3">
    <Skeleton className="size-8 shrink-0 rounded-full" />
    <div className="flex flex-col gap-1.5">
      <Skeleton className="h-3.5 w-40" />
      <Skeleton className="h-3 w-20" />
    </div>
  </div>
);

const FollowerRow = ({ edge }: { edge: Edge }) => {
  const t = useTranslations("core.follow.followers");

  return (
    <div className="flex h-14 items-center gap-3">
      <Avatar alt="" className="size-8" size={32} user={edge.user} />
      <div className="flex min-w-0 flex-1 flex-col">
        <UserFormat
          className="min-w-0 truncate text-sm"
          format
          link
          user={edge.user}
        />
        <span className="text-muted-foreground truncate text-xs">
          <DateFormat date={edge.followedAt} />
        </span>
      </div>
      {edge.viewer ? (
        edge.anonymous ? (
          <TooltipWithContent text={t("anonymous_hint")}>
            <Badge tabIndex={0} variant="outline">
              <EyeOffIcon aria-hidden="true" />
              {t("anonymous")}
            </Badge>
          </TooltipWithContent>
        ) : (
          <Badge variant="secondary">{t("you")}</Badge>
        )
      ) : null}
    </div>
  );
};

const FollowersList = ({
  edges,
  fetchNextPage,
  hasNextPage,
  isFetchingNextPage,
  total,
}: {
  edges: Edge[];
  fetchNextPage: () => unknown;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  total: number;
}) => {
  const t = useTranslations("core.follow.followers");
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const rowCount = edges.length + (hasNextPage ? SKELETON_ROWS : 0);
  // React Compiler skips this component; nothing memoized reads the virtualizer.
  // oxlint-disable-next-line react/incompatible-library
  const virtualizer = useVirtualizer({
    count: rowCount,
    estimateSize: () => ROW_PX,
    getItemKey: index => edges.at(index)?.user.id ?? `more-${index}`,
    getScrollElement: () => scrollRef.current,
    initialRect: INITIAL_RECT,
    overscan: 6,
  });
  const items = virtualizer.getVirtualItems();
  const lastIndex = items.at(-1)?.index ?? -1;

  const shouldLoadMore =
    hasNextPage &&
    !isFetchingNextPage &&
    lastIndex >= edges.length - PREFETCH_ROWS;

  // Not an event: the rendered range also reaches the end without a scroll
  // (a short first page), so this follows the virtualizer.
  React.useEffect(() => {
    // oxlint-disable-next-line react-you-might-not-need-an-effect/no-event-handler
    if (shouldLoadMore) void fetchNextPage();
  }, [fetchNextPage, shouldLoadMore]);

  return (
    <div
      className="-mx-6 max-h-[min(28rem,60dvh)] overflow-y-auto overscroll-contain px-6"
      ref={scrollRef}
    >
      <ul
        aria-busy={isFetchingNextPage}
        aria-label={t("title")}
        className="relative"
        style={{ height: virtualizer.getTotalSize() }}
      >
        {items.map(item => {
          const edge = edges.at(item.index);

          return (
            <li
              aria-posinset={edge ? item.index + 1 : undefined}
              aria-setsize={edge ? total : undefined}
              className="absolute inset-x-0"
              data-index={item.index}
              key={item.key}
              style={{ top: item.start }}
            >
              {edge ? <FollowerRow edge={edge} /> : <RowSkeleton />}
            </li>
          );
        })}
      </ul>
    </div>
  );
};

interface FollowersDialogProps {
  config: Pick<ContentFollowConfig, "contentTypeId" | "followers" | "id">;
  followerCount: number;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  userId: number;
}

const FollowersBody = ({
  config,
  followerCount,
  open,
  userId,
}: Omit<FollowersDialogProps, "onOpenChange">) => {
  const t = useTranslations("core.follow.followers");
  const tFollow = useTranslations("core.follow");
  const query = useInfiniteQuery({
    ...contentFollowersQueryOptions({ config, userId }),
    enabled: open,
  });

  if (query.isPending) {
    return (
      <div className="flex flex-col">
        {Array.from({ length: 5 }, (_, index) => (
          <RowSkeleton key={index} />
        ))}
      </div>
    );
  }

  if (query.isError) {
    const forbidden =
      query.error instanceof ContentFollowRequestError &&
      query.error.status === 403;

    return (
      <Empty className="border-0 p-0" role="alert">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <UsersIcon aria-hidden="true" />
          </EmptyMedia>
          <EmptyTitle>{t("load_error.title")}</EmptyTitle>
          <EmptyDescription>{t("load_error.desc")}</EmptyDescription>
        </EmptyHeader>
        {forbidden ? null : (
          <EmptyContent>
            <Button
              isLoading={query.isFetching}
              onClick={() => void query.refetch()}
              variant="outline"
            >
              <RotateCwIcon aria-hidden="true" />
              {tFollow("retry")}
            </Button>
          </EmptyContent>
        )}
      </Empty>
    );
  }

  const edges = query.data.pages.flatMap(page => page.edges);
  const anonymousCount = query.data.pages[0]?.anonymousCount ?? 0;

  if (edges.length === 0 && anonymousCount === 0) {
    return (
      <Empty className="border-0 p-0">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <UsersIcon aria-hidden="true" />
          </EmptyMedia>
          <EmptyTitle>{t("empty_title")}</EmptyTitle>
          <EmptyDescription>{t("empty_desc")}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <>
      {edges.length > 0 ? (
        <FollowersList
          edges={edges}
          fetchNextPage={query.fetchNextPage}
          hasNextPage={query.hasNextPage}
          isFetchingNextPage={query.isFetchingNextPage}
          total={followerCount - anonymousCount}
        />
      ) : null}
      {anonymousCount > 0 ? (
        <p className="text-muted-foreground flex items-center gap-2 border-t pt-3 text-sm leading-relaxed tabular-nums">
          <EyeOffIcon aria-hidden="true" className="size-4 shrink-0" />
          {t("anonymous_others", { count: anonymousCount })}
        </p>
      ) : null}
    </>
  );
};

/**
 * Who follows one record: a virtualized list that pages in as it scrolls.
 * Lazy-loaded by `ContentFollowButton`, and only queries while open.
 */
const FollowersDialog = ({ onOpenChange, ...props }: FollowersDialogProps) => {
  const t = useTranslations("core.follow.followers");

  return (
    <Dialog onOpenChange={onOpenChange} open={props.open}>
      <DialogContent className="overflow-hidden sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription className="tabular-nums">
            {t("desc", { count: props.followerCount })}
          </DialogDescription>
        </DialogHeader>
        <FollowersBody {...props} />
      </DialogContent>
    </Dialog>
  );
};

export default FollowersDialog;
