import { Skeleton } from "@/components/ui/skeleton";

/** Sized like the four built-in reasons, so the dialog rarely resizes. */
export const ReasonSkeleton = () => (
  <div aria-busy="true" className="flex flex-col gap-2">
    {[0, 1, 2, 3].map(row => (
      <Skeleton className="h-17.5 w-full rounded-lg" key={row} />
    ))}
  </div>
);
