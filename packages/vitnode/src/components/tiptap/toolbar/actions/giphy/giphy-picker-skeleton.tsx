import { cn } from "cn";

import { Skeleton } from "@/components/ui/skeleton";

/** The results area: a fixed height, so searching never resizes the picker. */
export const giphyResultsClassName =
  "h-[55dvh] overflow-y-auto overscroll-contain px-2 pt-1 pb-2 md:h-80";

const LANES = [
  ["h-32", "h-44", "h-28", "h-40"],
  ["h-44", "h-28", "h-40", "h-32"],
];

export const GiphyGridSkeleton = () => (
  <div aria-busy="true" className="flex gap-2">
    {LANES.map(lane => (
      <div className="flex flex-1 flex-col gap-2" key={lane.join()}>
        {lane.map(height => (
          <Skeleton className={cn("rounded-md", height)} key={height} />
        ))}
      </div>
    ))}
  </div>
);

/** Same size as the picker while its code loads. */
export const GiphyPickerSkeleton = () => (
  <div className="flex min-h-0 flex-col">
    <div className="p-2 pb-1">
      <Skeleton className="h-9 rounded-md pointer-coarse:h-11" />
    </div>
    <div className={cn(giphyResultsClassName, "overflow-hidden")}>
      <GiphyGridSkeleton />
    </div>
    <div className="shrink-0 border-t pb-[env(safe-area-inset-bottom)]">
      <div className="h-10" />
    </div>
  </div>
);
