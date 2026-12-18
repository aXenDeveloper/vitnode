import type { QueryClient } from "@tanstack/react-query";

import {
  accountStatusHistoryQueryOptions,
  accountStatusQueryOptions,
} from "@/views/moderation/warnings/warnings-api";

import {
  standingHistoryParams,
  type StandingRouteSearch,
} from "./route-search";

export * from "./route-search";

export const loadStandingRoute = async ({
  queryClient,
  search,
}: {
  queryClient: QueryClient;
  search: StandingRouteSearch;
}): Promise<void> => {
  await Promise.all([
    queryClient.query({
      ...accountStatusQueryOptions(),
      staleTime: "static",
    }),
    queryClient.query({
      ...accountStatusHistoryQueryOptions(standingHistoryParams(search)),
      staleTime: "static",
    }),
  ]);
};
