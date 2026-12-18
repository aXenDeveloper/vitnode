import { cn } from "cn";

import { Skeleton } from "@/components/ui/skeleton";

/** Reserve the timeline's date headings, connected markers and card column during the first read. */
export const SearchTimelineSkeleton = ({
  className,
}: {
  className?: string;
}) => (
  <div aria-hidden className={cn("@container min-w-0", className)}>
    {["cover", "comment"].map(kind => (
      <div className="flex gap-2.5 @2xl:gap-4" key={kind}>
        <div className="flex w-10 shrink-0 flex-col items-center @2xl:w-12">
          <div className="flex h-12 flex-col items-center">
            <span className="bg-border w-px grow" />
            <Skeleton className="size-3 rounded-full" />
            <span className="bg-border w-px grow" />
          </div>
          <span className="bg-border h-4 w-px" />
          <Skeleton className="size-8 rounded-full @2xl:size-9" />
          {kind === "cover" && <span className="bg-border w-px grow" />}
        </div>
        <div className="min-w-0 flex-1 pb-4">
          <div className="flex h-12 items-center">
            <Skeleton className="h-4 w-2/3 max-w-48" />
          </div>
          <div className="bg-card text-card-foreground ring-foreground/10 flex flex-col gap-3 rounded-3xl p-4 ring-1 @2xl:p-5">
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-2/3" />
            {kind === "cover" && (
              <Skeleton className="aspect-video w-full rounded-2xl @2xl:aspect-5/2" />
            )}
          </div>
        </div>
      </div>
    ))}
  </div>
);
