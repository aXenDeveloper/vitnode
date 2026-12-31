import { useQuery } from "@tanstack/react-query";
import { useLocale } from "use-intl";

import { searchFacetsQueryOptions } from "@/views/search/search-filters-query";

const sum = (types?: Record<string, number> | null) =>
  Object.values(types ?? {}).reduce((total, n) => total + n, 0);
export const profileTotals = (data?: {
  types: Record<string, number> | null;
  profileTypes?: Record<string, number>;
}) => ({
  count: sum(data?.profileTypes ?? data?.types),
  total: sum(data?.types),
});

/**
 * How many pieces of content the member wrote, summed from the search facets
 * with per-container exclusions. The browse view counts every result. Warmed in the
 * profile route loader for SSR.
 */
export const useProfileContentCount = (userId: number) => {
  const locale = useLocale();
  const facets = useQuery(
    searchFacetsQueryOptions({
      profile: true,
      locale,
      params: { authorIds: String(userId) },
    }),
  );
  return { ...profileTotals(facets.data), facets };
};
