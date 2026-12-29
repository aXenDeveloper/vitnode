import type { PluginRouteTranslator } from "@/routing";

import { adminTagsQueryOptions } from "@/views/admin/views/core/content/tags/tags-api";
import { ADMIN_TAG_PERMISSIONS } from "@/views/admin/views/core/shared/admin-permissions";

import type { AdminScreenContext } from "../screen";
import type { TagsRouteSearch } from "./route-search";

import { adminIdentityOf } from "../identity";
import { requireAdminPermission } from "../screen";
import { tagsQueryOf } from "./route-search";

export { ADMIN_TAGS_NAMESPACES } from "../namespaces";

export interface AdminTagsRouteData {
  description: string;
  title: string;
}

export const loadAdminTagsRoute = async ({
  adminAccess,
  queryClient,
  search,
  t,
}: AdminScreenContext & {
  search: TagsRouteSearch;
  t: PluginRouteTranslator;
}): Promise<AdminTagsRouteData> => {
  requireAdminPermission(adminAccess, ADMIN_TAG_PERMISSIONS.view);

  await queryClient.query({
    ...adminTagsQueryOptions(adminIdentityOf(adminAccess), tagsQueryOf(search)),
    staleTime: "static",
  });

  return {
    description: t("admin.content.tags.desc"),
    title: t("admin.content.tags.title"),
  };
};
