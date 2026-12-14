import { Skeleton } from "@vitnode/core/components/ui/skeleton";

/** The forum section's shape, so the card doesn't grow when it loads. */
export const ForumSectionPending = () => (
  <div aria-busy="true" className="flex flex-col gap-3">
    <Skeleton className="h-4 w-20" />
    <Skeleton className="h-5 w-40" />
  </div>
);
