import { Skeleton } from "@vitnode/core/components/ui/skeleton";

/** The forum section's shape, so the card doesn't grow when it loads. */
export const ForumSectionPending = () => (
  <div aria-busy="true" className="flex flex-col gap-3 rounded-xl p-1">
    <Skeleton className="ms-3 mt-3 h-4 w-20" />
    <div className="grid grid-cols-2 gap-1.5">
      <Skeleton className="h-20 rounded-lg" />
      <Skeleton className="h-20 rounded-lg" />
    </div>
  </div>
);
