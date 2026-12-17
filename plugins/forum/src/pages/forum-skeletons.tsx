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
    className="bg-card flex flex-col rounded-xl border shadow-xs"
  >
    <div className="flex items-center gap-3 px-4 pt-4">
      {withForum ? (
        <Skeleton className="size-11 shrink-0 rounded-xl" />
      ) : (
        <Skeleton className="size-10 shrink-0 rounded-full" />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {withForum ? <Skeleton className="h-4 w-32" /> : null}
        <Skeleton className="h-3.5 w-40 max-w-full" />
      </div>
      <div className="flex min-w-12 shrink-0 flex-col items-center gap-1">
        <Skeleton className="h-5 w-8 rounded-md" />
        <Skeleton className="h-3 w-12" />
      </div>
    </div>

    <div className="flex flex-col gap-3 px-4 pt-3 pb-4">
      <Skeleton className="h-6 w-4/5" />
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-11/12" />
        <Skeleton className="hidden h-4 w-2/3 sm:block" />
      </div>
    </div>

    <div className="flex items-center justify-between gap-2 border-t px-4 py-2">
      <Skeleton className="size-8 rounded-full" />
      <Skeleton className="h-8 w-28" />
    </div>

    <div className="bg-muted/40 flex items-center gap-3 rounded-b-xl border-t px-4 py-3">
      <Skeleton className="h-10 flex-1 rounded-full" />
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
    className="bg-card flex flex-col gap-2 rounded-xl border p-2 shadow-xs"
  >
    <Skeleton className="mx-2 mt-2 h-4 w-20" />
    <div className="flex flex-col gap-0.5">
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
        <Skeleton className="h-6 w-16" />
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

/** `/forum/:slug` while it loads: the cover header, then the forum's feed. */
export const ForumPendingSkeleton = () => (
  <PendingRegion className="mx-auto flex w-full max-w-7xl flex-col gap-3 px-4 pt-3 pb-28">
    <div className="flex h-11 items-center">
      <Skeleton className="h-4 w-28" />
    </div>
    <div
      aria-hidden="true"
      className="bg-card flex flex-col overflow-hidden rounded-2xl border shadow-xs"
    >
      <Skeleton className="h-32 rounded-none md:h-44" />
      <div className="relative -mt-10 flex flex-col gap-4 px-4 pb-5 md:-mt-12 md:flex-row md:items-end md:justify-between md:gap-6 md:px-6 md:pb-6">
        <div className="flex min-w-0 flex-col gap-3">
          <div className="bg-card flex size-20 rounded-2xl p-1 shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_2px_8px_-2px_rgb(0_0_0/0.12)] md:size-24 dark:shadow-[0_0_0_1px_rgb(255_255_255/0.1)]">
            <Skeleton className="size-full rounded-xl" />
          </div>
          <div className="flex flex-col gap-2">
            <Skeleton className="h-9 w-56 max-w-full" />
            <Skeleton className="h-4 w-80 max-w-full" />
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Skeleton className="h-7 w-24 rounded-full" />
            <Skeleton className="h-7 w-28 rounded-full" />
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Skeleton className="h-9 w-24" />
          <Skeleton className="h-9 w-32" />
        </div>
      </div>
    </div>

    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-5">
      <Skeleton className="h-11 lg:hidden" />
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex min-h-14 items-center">
          <FeedToolbarSkeleton />
        </div>
        <FeedCardsSkeleton withForum />
      </div>
      <aside className="hidden flex-col gap-4 pt-2 lg:flex">
        <ForumTreeSkeleton />
      </aside>
    </div>
  </PendingRegion>
);
