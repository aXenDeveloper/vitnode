import { Skeleton } from "@vitnode/core/components/ui/skeleton";

/** Reserve one row per draft choice until the sortable editor is ready. */
export const PollEditorPending = ({ count }: { count: number }) => (
  <div aria-busy className="flex flex-col gap-4">
    <div className="flex flex-col">
      <div className="flex min-h-10 items-center pointer-coarse:min-h-11">
        <Skeleton className="h-5 w-20" />
      </div>
      <Skeleton className="mt-1 h-11 w-full rounded-lg" />
      <div className="flex flex-col gap-2 py-2">
        {Array.from({ length: count }, (_, index) => (
          // oxlint-disable-next-line react/no-array-index-key -- one placeholder per position
          <Skeleton className="h-11.5 w-full rounded-lg" key={index} />
        ))}
      </div>
      <div className="flex min-h-11 items-center justify-between">
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-5 w-16" />
      </div>
    </div>
    <div className="flex items-center justify-between">
      <Skeleton className="h-9 w-32 pointer-coarse:h-11" />
      <Skeleton className="h-5 w-20" />
    </div>
  </div>
);
