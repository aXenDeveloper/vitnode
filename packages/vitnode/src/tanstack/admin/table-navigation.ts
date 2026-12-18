import React from "react";

import type { DataTableNavigation } from "@/components/table/navigation";

import type { AdminTableNavigate } from "./table-search";

/** Bridge the table controls to the route's URL converters without resetting scroll. */
export const useTableNavigation = <TInput, TSearch>(
  search: TInput,
  navigate: AdminTableNavigate<TSearch>,
  toParams: (input: TInput) => URLSearchParams,
  from: (nextSearch: string) => TSearch,
): DataTableNavigation => {
  const searchParams = React.useMemo(
    () => toParams(search),
    [search, toParams],
  );
  return React.useMemo<DataTableNavigation>(
    () => ({
      navigate: async nextSearch => {
        await navigate({ resetScroll: false, search: from(nextSearch) });
      },
      searchParams,
    }),
    [from, navigate, searchParams],
  );
};
