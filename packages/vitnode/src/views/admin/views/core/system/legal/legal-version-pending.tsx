import { Skeleton } from "@/components/ui/skeleton";

export const LegalVersionPending = () => (
  <div aria-busy="true" className="flex flex-col gap-3 p-6">
    <Skeleton className="h-6 w-2/3" />
    <Skeleton className="h-20 w-full max-w-prose" />
    <Skeleton className="h-4 w-full max-w-prose" />
    <Skeleton className="h-4 w-5/6 max-w-prose" />
  </div>
);
