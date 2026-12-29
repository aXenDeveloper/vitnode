import type { PluginRouteTranslator } from "@/routing";
import type { AdminBansParams } from "@/views/admin/views/core/users/bans/bans-api";

import { ADMIN_BAN_PERMISSIONS } from "@/views/admin/views/core/shared/admin-permissions";
import { adminBansQueryOptions } from "@/views/admin/views/core/users/bans/bans-api";

import type { AdminScreenContext } from "../screen";

import { requireAdminPermission } from "../screen";

export const ADMIN_BANS_NAMESPACES = ["admin.bans", "core.global"] as const;

/** What {@link loadAdminBansRoute} returns, and therefore what `head` receives. */
export interface AdminBansRouteData {
  description: string;
  params: AdminBansParams;
  title: string;
}

export const loadAdminBansRoute = async ({
  adminAccess,
  params,
  queryClient,
  t,
}: AdminScreenContext & {
  params: AdminBansParams;
  t: PluginRouteTranslator;
}): Promise<AdminBansRouteData> => {
  requireAdminPermission(adminAccess, ADMIN_BAN_PERMISSIONS.view);

  await queryClient.query({
    ...adminBansQueryOptions(params),
    staleTime: "static",
  });

  return {
    description: t("admin.bans.desc"),
    params,
    title: t("admin.bans.title"),
  };
};
