import type { QueryClient } from "@tanstack/react-query";

import type { PluginRouteTranslator } from "@/routing";

import {
  contentTrashQueryOptions,
  contentTrashTypesQueryOptions,
} from "@/views/moderation/modcp/trash/trash-query";

import type { AuthenticatedState } from "../auth/state";
import type { ModcpRouteData } from "./route";
import type { ContentTrashRouteSearch } from "./trash-route-search";

import { requireModeratorRoute, warmModcpNavCounts } from "./route";
import { contentTrashRouteParams } from "./trash-route-search";

/**
 * `/modcp/trash`: the Recycle Bin entries a moderator may restore or purge.
 * A moderator without a bin grant gets the screen's own explanation, not a
 * crash - the warm-up swallows the `403`.
 */
export const loadModcpTrashRoute = async ({
  auth,
  queryClient,
  search,
  t,
}: {
  auth: AuthenticatedState;
  queryClient: QueryClient;
  search: ContentTrashRouteSearch;
  t: PluginRouteTranslator;
}): Promise<ModcpRouteData> => {
  requireModeratorRoute(auth);
  await Promise.all([
    queryClient
      .query({
        ...contentTrashQueryOptions(contentTrashRouteParams(search)),
        staleTime: "static",
      })
      .catch(() => undefined),
    queryClient
      .query({ ...contentTrashTypesQueryOptions(), staleTime: "static" })
      .catch(() => undefined),
    warmModcpNavCounts(queryClient),
  ]);

  return {
    description: t("core.moderation.modcp.trash.desc"),
    title: t("core.moderation.modcp.trash.title"),
  };
};
