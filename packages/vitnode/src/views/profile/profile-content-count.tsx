import { useQuery } from "@tanstack/react-query";
import React from "react";
import { useLocale } from "use-intl";

import { Skeleton } from "@/components/ui/skeleton";
import { SlidingNumber } from "@/components/ui/sliding-number";
import { searchFacetsQueryOptions } from "@/views/search/search-filters-query";

/**
 * How many pieces of content the member wrote, summed from the search facets
 * (the same total as **All content** in the browse view). Warmed in the
 * profile route loader for SSR.
 */
export const useProfileContentCount = (userId: number) => {
  const locale = useLocale();
  const facets = useQuery(
    searchFacetsQueryOptions({ locale, params: { authorIds: String(userId) } }),
  );
  const count = Object.values(facets.data?.types ?? {}).reduce(
    (sum, value) => sum + value,
    0,
  );

  return { count, facets };
};

/**
 * The member's content count as a rolling number: a number-sized skeleton
 * until it arrives, so the row doesn't move, and a dash when it fails.
 */
export const ProfileContentCount = ({
  pendingClassName = "my-1 h-4 w-8",
  userId,
}: {
  /** The skeleton's size; match the line it sits on. */
  pendingClassName?: string;
  userId: number;
}) => {
  const locale = useLocale();
  const numberFormat = React.useMemo(
    () => new Intl.NumberFormat(locale),
    [locale],
  );
  const { count, facets } = useProfileContentCount(userId);

  if (facets.isPending) return <Skeleton className={pendingClassName} />;
  if (facets.isError) return <span className="text-muted-foreground">-</span>;

  return <SlidingNumber formatter={numberFormat} value={count} />;
};
