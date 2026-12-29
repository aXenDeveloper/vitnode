import { Skeleton } from "@/components/ui/skeleton";

import { PROMOTION_HISTORY_PAGE_SIZE } from "./role-promotions-api";

/** The members table while it loads, with a row for each member to come. */
export const PromotionMembersSkeleton = ({ count }: { count: number }) => (
  <div
    aria-hidden="true"
    className="ring-foreground/10 flex flex-col overflow-hidden rounded-xl ring-1"
  >
    <div className="flex h-10 items-center border-b px-4">
      <Skeleton className="h-3 w-20" />
    </div>
    {Array.from(
      { length: Math.min(Math.max(count, 1), PROMOTION_HISTORY_PAGE_SIZE) },
      (_, index) => (
        <div
          className="flex h-15 items-center gap-3 border-b px-4 last:border-b-0"
          key={index}
        >
          <Skeleton className="size-8 shrink-0 rounded-full" />
          <Skeleton className="h-4 w-32" />
          <Skeleton className="ms-auto h-4 w-24" />
        </div>
      ),
    )}
  </div>
);
