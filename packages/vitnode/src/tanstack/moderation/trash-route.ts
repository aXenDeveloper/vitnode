import type { QueryClient } from "@tanstack/react-query";

import type { PluginRouteTranslator } from "@/routing";
import type { AdminContentTrashRouteSearch } from "@/tanstack/admin/content-trash/route-search";

import { adminContentTrashRouteParams } from "@/tanstack/admin/content-trash/route-search";
import { modcpTrashQueryOptions } from "@/views/moderation/modcp/trash/modcp-trash-query";

import type { AuthenticatedState } from "../auth/state";
import type { ModcpRouteData } from "./route";

import { requireModeratorRoute, warmModcpNavCounts } from "./route";

/**
 * `/modcp/trash`: the Recycle Bin entries a moderator may restore. A missing
 * `can_restore_trashed` grant is the screen's own empty state, not a crash -
 * the warm-up swallows the `403`.
 */
export const loadModcpTrashRoute = async ({
  auth,
  queryClient,
  search,
  t,
}: {
  auth: AuthenticatedState;
  queryClient: QueryClient;
  search: AdminContentTrashRouteSearch;
  t: PluginRouteTranslator;
}): Promise<ModcpRouteData> => {
  requireModeratorRoute(auth);
  await Promise.all([
    queryClient
      .query({
        ...modcpTrashQueryOptions(adminContentTrashRouteParams(search)),
        staleTime: "static",
      })
      .catch(() => undefined),
    warmModcpNavCounts(queryClient),
  ]);

  return {
    description: t("core.moderation.modcp.trash.desc"),
    title: t("core.moderation.modcp.trash.title"),
  };
};
