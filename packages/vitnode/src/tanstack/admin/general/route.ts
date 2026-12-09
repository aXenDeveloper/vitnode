import type { PluginRouteTranslator } from "@/routing";

import { adminSiteSettingsQueryOptions } from "@/views/admin/views/core/system/general/general-query";

import type { AdminScreenContext } from "../screen";

import { requireAdminPermission } from "../screen";

/** Messages of AdminCP → System → General. */
export const ADMIN_GENERAL_NAMESPACES = [
  "admin.system.general",
  "admin.system.counter",
  "core.global",
] as const;

export interface AdminGeneralRouteData {
  description: string;
  title: string;
}

export const SITE_SETTINGS_MODULE = "site_settings";

const SITE_SETTINGS_MANAGE_PERMISSION = {
  module: SITE_SETTINGS_MODULE,
  permission: "can_manage",
} as const;

/** The General screen's loader: permission, then the saved settings. */
export const loadAdminGeneralRoute = async ({
  adminAccess,
  queryClient,
  t,
}: AdminScreenContext & {
  t: PluginRouteTranslator;
}): Promise<AdminGeneralRouteData> => {
  requireAdminPermission(adminAccess, SITE_SETTINGS_MANAGE_PERMISSION);

  await queryClient.query({
    ...adminSiteSettingsQueryOptions(),
    staleTime: "static",
  });

  return {
    description: t("admin.system.general.desc"),
    title: t("admin.system.general.title"),
  };
};
