import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { cn } from "cn";

/*
 * Placeholders shaped like the forum's pages, so the layout holds still when
 * the real page replaces them. Kept apart from the pages themselves: the
 * route manifest imports these eagerly, the pages load lazily.
 */

const keys = (count: number) => Array.from({ length: count }, (_, i) => i);

const PendingRegion = ({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) => (
  <div aria-busy="true" className={className} data-slot="route-pending">
    <span className="sr-only" role="status">
      Loading
    </span>
    {children}
  </div>
);

/**
 * One topic card while it loads: the header, title, excerpt, the points and
 * comments bar, and the reply box under it. `withForum` draws the forum's
 * icon tile (the all-forums feed); without it the author's avatar leads, as
 * on a forum's own page.
 */
export const FeedCardSkeleton = ({ withForum }: { withForum: boolean }) => (
  <div
    aria-hidden="true"
    className="bg-card text-card-foreground ring-border/50 flex flex-col rounded-xl p-1 ring-1"
  >
    <div className="flex items-center gap-3 px-3 py-2.5">
      <Skeleton
        className={cn(
          "size-10 shrink-0",
          withForum ? "rounded-lg" : "rounded-full",
        )}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <Skeleton className="h-4 w-32 max-w-full" />
        <Skeleton className="h-3.5 w-40 max-w-full" />
      </div>
      <Skeleton className="h-7 w-10 shrink-0 rounded-md" />
    </div>

    <div className="bg-popover text-popover-foreground ring-border flex flex-col gap-3 rounded-lg px-4 py-3 ring-1">
      <Skeleton className="h-6 w-4/5" />
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-11/12" />
        <Skeleton className="hidden h-4 w-2/3 sm:block" />
      </div>
      <div className="flex items-center justify-between gap-2 border-t pt-2">
        <Skeleton className="size-8 rounded-full" />
        <Skeleton className="h-8 w-28" />
      </div>
    </div>
    <div className="flex items-center gap-3 px-3 py-2.5">
      <Skeleton className="h-9 flex-1 rounded-md" />
    </div>
  </div>
);

const FeedToolbarSkeleton = () => (
  <Skeleton className="h-11 w-full rounded-lg sm:h-9 sm:w-md sm:max-w-full" />
);

const FeedCardsSkeleton = ({ withForum }: { withForum: boolean }) => (
  <div className="flex flex-col gap-3">
    {keys(3).map(key => (
      <FeedCardSkeleton key={key} withForum={withForum} />
    ))}
  </div>
);

const TREE_ROWS = [
  { depth: 0, id: "a", width: "w-28" },
  { depth: 1, id: "a1", width: "w-24" },
  { depth: 1, id: "a2", width: "w-20" },
  { depth: 0, id: "b", width: "w-32" },
  { depth: 0, id: "c", width: "w-24" },
  { depth: 1, id: "c1", width: "w-28" },
] as const;

/** The sidebar's forum tree: parents with their subforums indented. */
const ForumTreeSkeleton = () => (
  <div
    aria-hidden="true"
    className="bg-card text-card-foreground ring-border/50 flex flex-col gap-3 rounded-xl p-1 ring-1"
  >
    <Skeleton className="mx-2 mt-2 h-4 w-20" />
    <div className="bg-popover text-popover-foreground ring-border flex flex-col gap-0.5 rounded-lg p-1 ring-1">
      {TREE_ROWS.map(row => (
        <div
          className={cn(
            "flex items-center gap-3 p-2",
            row.depth === 1 && "border-border ms-6 border-s ps-4",
          )}
          key={row.id}
        >
          <Skeleton
            className={cn(
              "shrink-0 rounded-lg",
              row.depth === 0 ? "size-8" : "size-6",
            )}
          />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <Skeleton className={cn("h-3.5", row.width)} />
              <Skeleton className="h-3 w-6" />
            </div>
            <Skeleton className="h-3.5 w-11/12" />
          </div>
        </div>
      ))}
    </div>
  </div>
);

/** `/forum` while it loads: the feed with its sort, beside the forum tree. */
export const ForumsPendingSkeleton = () => (
  <PendingRegion className="container mx-auto grid max-w-7xl gap-5 px-4 py-4 sm:py-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
    <div className="flex min-w-0 flex-col gap-3 sm:gap-4">
      <div
        aria-hidden="true"
        className="flex h-11 items-center justify-between gap-4 sm:h-9"
      >
        <Skeleton className="h-8 w-20" />
        <Skeleton className="h-9 w-28" />
      </div>

      <div className="flex min-w-0 flex-col gap-3 sm:gap-4">
        <Skeleton className="h-12 w-full rounded-lg lg:hidden" />
        <FeedToolbarSkeleton />
        <FeedCardsSkeleton withForum />
      </div>
    </div>

    <aside className="hidden flex-col gap-4 lg:flex">
      <ForumTreeSkeleton />
    </aside>
  </PendingRegion>
);

/** `/forum/:slug` while it loads: the forum header, then the forum's feed. */
export const ForumPendingSkeleton = () => (
  <PendingRegion className="container mx-auto flex max-w-7xl flex-col gap-3 px-4 pt-3 pb-28">
    <div className="flex h-11 items-center">
      <Skeleton className="h-4 w-28" />
    </div>
    <div
      aria-hidden="true"
      className="bg-card text-card-foreground ring-border/50 rounded-xl p-1 ring-1"
    >
      <Skeleton className="h-32 rounded-t-lg md:h-44" />
      <div className="bg-popover text-popover-foreground flex flex-col gap-3 rounded-b-lg px-4 pb-4 sm:px-6 sm:pb-6">
        <Skeleton className="relative -mt-10 size-20 rounded-2xl sm:-mt-12 sm:size-24" />
        <div className="flex min-w-0 flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="flex min-w-0 flex-col gap-2">
            <Skeleton className="h-8 w-40 max-w-full" />
            <Skeleton className="h-4 w-48 max-w-full" />
          </div>
          <div className="flex flex-wrap gap-2">
            <Skeleton className="h-8 w-24" />
            <Skeleton className="h-8 w-32" />
          </div>
        </div>
      </div>
    </div>

    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-5">
      <Skeleton className="h-11 lg:hidden" />
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex min-h-14 items-center">
          <FeedToolbarSkeleton />
        </div>
        <FeedCardsSkeleton withForum={false} />
      </div>
      <aside className="hidden flex-col gap-4 pt-2 lg:flex">
        <ForumTreeSkeleton />
      </aside>
    </div>
  </PendingRegion>
);
