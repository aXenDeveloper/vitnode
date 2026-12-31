import { Skeleton } from "@/components/ui/skeleton";

/** A card's shape while its page loads, so the list does not jump. */
export const BookmarkCardSkeleton = () => (
  <div className="bg-card ring-border flex gap-3 rounded-xl p-3 shadow-sm ring-1 sm:p-4">
    <Skeleton className="aspect-video w-24 shrink-0 rounded-lg sm:w-36" />
    <div className="flex min-w-0 flex-1 flex-col gap-2 py-1">
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-5 w-4/5" />
      <Skeleton className="hidden h-4 w-full sm:block" />
    </div>
  </div>
);

/** The list's pending state: the header, the filters and three cards. */
export const BookmarksPendingSkeleton = () => (
  <div className="container mx-auto flex max-w-4xl flex-col gap-6 px-4 py-8">
    <div className="flex flex-col gap-2">
      <Skeleton className="h-9 w-48" />
      <Skeleton className="h-5 w-80 max-w-full" />
    </div>
    <Skeleton className="h-9 w-64" />
    <div className="flex flex-col gap-3">
      <BookmarkCardSkeleton />
      <BookmarkCardSkeleton />
      <BookmarkCardSkeleton />
    </div>
  </div>
);
