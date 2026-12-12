import type { PluginRouteTranslator } from "@/routing";

import { adminWordFiltersQueryOptions } from "@/views/admin/views/core/moderation/word-filter/word-filter-api";
import { ADMIN_WORD_FILTER_PERMISSIONS } from "@/views/admin/views/core/shared/admin-permissions";

import type { AdminScreenContext } from "../screen";

import { adminIdentityOf } from "../identity";
import { requireAdminPermission } from "../screen";

export const ADMIN_WORD_FILTER_NAMESPACES = [
  "admin.moderation.word_filter",
  "core.global",
] as const;

export interface AdminWordFilterRouteData {
  description: string;
  title: string;
}

export const loadAdminWordFilterRoute = async ({
  adminAccess,
  queryClient,
  t,
}: AdminScreenContext & {
  t: PluginRouteTranslator;
}): Promise<AdminWordFilterRouteData> => {
  requireAdminPermission(adminAccess, ADMIN_WORD_FILTER_PERMISSIONS.view);

  await queryClient.query({
    ...adminWordFiltersQueryOptions(adminIdentityOf(adminAccess)),
    staleTime: "static",
  });

  return {
    description: t("admin.moderation.word_filter.desc"),
    title: t("admin.moderation.word_filter.title"),
  };
};
