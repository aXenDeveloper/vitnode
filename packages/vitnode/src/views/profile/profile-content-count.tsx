import { useQuery } from "@tanstack/react-query";
import { useLocale } from "use-intl";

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
