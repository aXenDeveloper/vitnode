import { Card, CardPanel } from "@vitnode/core/components/ui/card";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { PageBlockSkeleton } from "@vitnode/core/tanstack/page-block";

/** Rows of an icon tile beside two lines of text. */
export const BlockRowsSkeleton = ({
  hasHeader,
  rows,
}: {
  hasHeader: boolean;
  rows: number;
}) => (
  <PageBlockSkeleton hasHeader={hasHeader}>
    <Card>
      <CardPanel>
        {Array.from({ length: rows }, (_, row) => (
          <div className="flex items-center gap-3 px-4 py-3" key={row}>
            <Skeleton className="size-10 shrink-0 rounded-lg" />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <Skeleton className="h-5 w-3/5" />
              <Skeleton className="h-4.5 w-2/5" />
            </div>
          </div>
        ))}
      </CardPanel>
    </Card>
  </PageBlockSkeleton>
);
