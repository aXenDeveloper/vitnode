import type { ContentTarget } from "@vitnode/api/content/target";

import { Skeleton } from "@/components/ui/skeleton";

import type { ReactionCatalogItem } from "./query";

export interface WhoReactedProps {
  catalog: ReactionCatalogItem[];
  counts: { code: string; count: number }[];
  initialFilter?: null | string;
  target: ContentTarget;
  total: number;
}

export const WhoReactedSkeleton = () => (
  <ul aria-hidden="true" className="flex flex-col gap-1 px-2">
    {Array.from({ length: 5 }, (_, index) => (
      <li className="flex items-center gap-3 py-1.5" key={index}>
        <Skeleton className="size-8 rounded-full" />
        <Skeleton className="h-4 w-32" />
      </li>
    ))}
  </ul>
);

/** The filter and the list, while their code loads. */
export const WhoReactedPending = ({
  reactions,
}: {
  /** How many reactions the filter offers. */
  reactions: number;
}) => (
  <>
    <div aria-hidden="true" className="flex flex-wrap gap-1 border-b px-4 py-2">
      {Array.from({ length: reactions + 1 }, (_, index) => (
        <Skeleton className="h-8 w-14" key={index} />
      ))}
    </div>
    <div className="p-2">
      <WhoReactedSkeleton />
    </div>
  </>
);
