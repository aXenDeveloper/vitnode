import { Skeleton } from "@/components/ui/skeleton";

export const SSOButtonsSkeleton = ({ count = 2 }: { count?: number }) => (
  <div className="flex flex-wrap gap-2">
    {Array.from({ length: count }, (_, index) => (
      <Skeleton className="h-10 grow basis-28" key={index} />
    ))}
  </div>
);
