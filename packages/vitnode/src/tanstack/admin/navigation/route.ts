import type { PluginRouteTranslator } from "@/routing";

import { navigationIntlQueryOptions } from "@/tanstack/layout/header";
import { adminSiteNavigationQueryOptions } from "@/views/admin/views/core/system/navigation/navigation-query";
import { getVitNodeConfig } from "@/vitnode.config";

import type { AdminScreenContext } from "../screen";

import { requireAdminPermission } from "../screen";

/** Messages of AdminCP → System → Navigation. */
export const ADMIN_NAVIGATION_NAMESPACES = [
  "admin.system.navigation",
  "admin.system.counter",
  "core.global",
] as const;

export interface AdminNavigationRouteData {
  description: string;
  title: string;
}

const SITE_NAVIGATION_MANAGE_PERMISSION = {
  module: "site_navigation",
  permission: "can_manage",
} as const;

/**
 * The Navigation screen's loader: permission, then the published menus and
 * the configured menus' messages of every language (the editor opens on a
 * copy of the configured menus while nothing is published).
 */
export const loadAdminNavigationRoute = async ({
  adminAccess,
  queryClient,
  t,
}: AdminScreenContext & {
  t: PluginRouteTranslator;
}): Promise<AdminNavigationRouteData> => {
  requireAdminPermission(adminAccess, SITE_NAVIGATION_MANAGE_PERMISSION);

  await Promise.all([
    queryClient.query({
      ...adminSiteNavigationQueryOptions(),
      staleTime: "static",
    }),
    ...getVitNodeConfig().i18n.locales.map(async locale =>
      queryClient.query({
        ...navigationIntlQueryOptions(locale.code),
        staleTime: "static",
      }),
    ),
  ]);

  return {
    description: t("admin.system.navigation.desc"),
    title: t("admin.system.navigation.title"),
  };
};
