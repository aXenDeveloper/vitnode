import type { QueryClient } from "@tanstack/react-query";

import type { PluginRouteTranslator } from "@/routing";

import {
  warningReasonsQueryOptions,
  warningsListQueryOptions,
} from "@/views/moderation/warnings/warnings-api";

import type { AuthenticatedState } from "../auth/state";
import type { ModcpRouteData } from "./route";

import { requireModeratorRoute, warmModcpNavCounts } from "./route";
import {
  modcpWarningsFilter,
  type ModcpWarningsRouteSearch,
} from "./warnings-route-search";

export * from "./warnings-route-search";

export const loadModcpWarningsRoute = async ({
  auth,
  queryClient,
  search,
  t,
}: {
  auth: AuthenticatedState;
  queryClient: QueryClient;
  search: ModcpWarningsRouteSearch;
  t: PluginRouteTranslator;
}): Promise<ModcpRouteData> => {
  requireModeratorRoute(auth);
  await Promise.all([
    queryClient.query({
      ...warningsListQueryOptions(modcpWarningsFilter(search)),
      staleTime: "static",
    }),
    // The reason filter renders only once reasons exist; warming them keeps
    // it from popping in and nudging the member filter after hydration. A
    // failure is left to the filter's own query.
    queryClient.query(warningReasonsQueryOptions()).catch(() => undefined),
    warmModcpNavCounts(queryClient),
  ]);

  return {
    description: t("core.moderation.warn.list.desc"),
    title: t("core.moderation.warn.list.title"),
  };
};
