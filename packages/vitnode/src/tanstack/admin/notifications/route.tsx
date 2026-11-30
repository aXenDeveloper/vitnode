import type { PluginRouteTranslator } from "@/routing";

import { notificationsOverviewQueryOptions } from "@/views/admin/views/core/system/notifications/notifications-query";

import type { AdminScreenContext } from "../screen";

import { requireAdminPermission } from "../screen";

export const ADMIN_NOTIFICATIONS_NAMESPACES = [
  "admin.system.notifications",
  "core.global",
] as const;

export interface AdminNotificationsRouteData {
  description: string;
  title: string;
}

export const NOTIFICATIONS_MODULE = "notifications";

const NOTIFICATIONS_VIEW_PERMISSION = {
  module: NOTIFICATIONS_MODULE,
  permission: "can_view",
} as const;

export const loadAdminNotificationsRoute = async ({
  adminAccess,
  queryClient,
  t,
}: AdminScreenContext & {
  t: PluginRouteTranslator;
}): Promise<AdminNotificationsRouteData> => {
  requireAdminPermission(adminAccess, NOTIFICATIONS_VIEW_PERMISSION);

  await queryClient.query({
    ...notificationsOverviewQueryOptions(),
    staleTime: "static",
  });

  return {
    description: t("admin.system.notifications.desc"),
    title: t("admin.system.notifications.title"),
  };
};
