import { Skeleton } from "@vitnode/core/components/ui/skeleton";

/** Reserve one row per draft choice until the sortable editor is ready. */
export const PollEditorPending = ({ count }: { count: number }) => (
  <div aria-busy className="flex flex-col gap-5">
    <div className="flex flex-col gap-2">
      <Skeleton className="h-5 w-20" />
      <Skeleton className="h-11 w-full rounded-lg" />
    </div>
    <div className="flex flex-col gap-2">
      <Skeleton className="h-5 w-16" />
      <div className="flex flex-col gap-2 py-1">
        {Array.from({ length: count }, (_, index) => (
          // oxlint-disable-next-line react/no-array-index-key -- one placeholder per position
          <Skeleton className="h-11.5 w-full rounded-lg" key={index} />
        ))}
      </div>
      <Skeleton className="h-8 w-28 pointer-coarse:h-11" />
    </div>
    <div className="border-border border-t pt-2">
      <Skeleton className="h-11 w-40" />
    </div>
  </div>
);
