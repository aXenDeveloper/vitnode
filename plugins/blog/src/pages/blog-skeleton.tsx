import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { cn } from "cn";

const pendingRowKeys = (rows: number): number[] =>
  Array.from({ length: rows }, (_, index) => index);

const frame =
  "bg-card text-card-foreground ring-border/50 flex min-w-0 flex-col rounded-xl p-1 ring-1";

const BylineSkeleton = () => (
  <div className="flex items-center gap-2">
    <Skeleton className="size-6 shrink-0 rounded-full" />
    <Skeleton className="h-4 w-32 max-w-1/2" />
    <Skeleton className="ms-auto h-4 w-10" />
  </div>
);

const CardRowSkeleton = () => (
  <div className={cn(frame, "@container/story")}>
    <div className="bg-popover text-popover-foreground grid grid-cols-1 overflow-hidden rounded-lg @xl/story:grid-cols-[minmax(12rem,31%)_minmax(0,1fr)]">
      <Skeleton className="aspect-video h-full w-full rounded-none" />
      <div className="flex min-w-0 flex-col gap-2.5 p-4">
        <Skeleton className="h-6 w-20 rounded-md" />
        <Skeleton className="h-7 w-4/5" />
        <div className="mt-auto pt-1">
          <BylineSkeleton />
        </div>
      </div>
    </div>
  </div>
);

const TileSkeleton = ({ lead }: { lead?: boolean }) => (
  <div className={cn(frame, lead && "sm:col-span-2 lg:row-span-2")}>
    <Skeleton
      className={cn(
        "w-full flex-1 rounded-lg",
        lead ? "min-h-72 sm:min-h-96" : "min-h-44 sm:min-h-48",
      )}
    />
    <div className="px-2.5 pt-2 pb-1.5">
      <BylineSkeleton />
    </div>
  </div>
);

const SidebarSkeleton = () => (
  <div className={cn(frame, "hidden self-start lg:flex")}>
    <div className="flex items-center gap-2 px-2 py-2.5">
      <Skeleton className="size-5" />
      <Skeleton className="h-5 w-24" />
    </div>
    <div className="bg-popover text-popover-foreground flex flex-col gap-0.5 rounded-lg p-1">
      {pendingRowKeys(6).map(key => (
        <div className="flex min-h-9 items-center gap-2.5 px-2.5" key={key}>
          <Skeleton className="size-3 shrink-0 rounded-xs" />
          <Skeleton className="h-4 flex-1" />
          <Skeleton className="h-5 w-6 rounded-full" />
        </div>
      ))}
    </div>
  </div>
);

const BlogSkeleton = ({ isCategory }: { isCategory: boolean }) => (
  <div
    aria-busy="true"
    className="container mx-auto flex max-w-7xl flex-col px-4 py-4 sm:py-6"
    data-slot="route-pending"
  >
    <span className="sr-only" role="status">
      Loading
    </span>
    <div aria-hidden="true" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        {isCategory ? (
          <div className="flex h-11 items-center">
            <Skeleton className="h-4 w-24" />
          </div>
        ) : null}
        <Skeleton className="h-8 w-40 sm:h-9" />
        <Skeleton
          className={cn("h-6 max-w-full", isCategory ? "w-20" : "w-72")}
        />
      </div>

      <div className="flex gap-2 overflow-hidden py-1 lg:hidden">
        {pendingRowKeys(4).map(key => (
          <Skeleton
            className="h-9 w-24 shrink-0 rounded-md pointer-coarse:h-11"
            key={key}
          />
        ))}
      </div>

      {isCategory ? null : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:grid-rows-2">
            <TileSkeleton lead />
            <TileSkeleton />
            <TileSkeleton />
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <TileSkeleton />
            <TileSkeleton />
            <TileSkeleton />
          </div>
        </>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-4">
          <Skeleton className="h-7 w-40" />
          {pendingRowKeys(isCategory ? 4 : 3).map(key => (
            <CardRowSkeleton key={key} />
          ))}
        </div>
        <SidebarSkeleton />
      </div>
    </div>
  </div>
);

export const BlogPendingSkeleton = () => <BlogSkeleton isCategory={false} />;

export const BlogCategoryPendingSkeleton = () => <BlogSkeleton isCategory />;
