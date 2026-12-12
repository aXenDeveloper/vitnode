import type { PluginRouteTranslator } from "@/routing";

import { ADMIN_WEBHOOK_PERMISSIONS } from "@/views/admin/views/core/shared/admin-permissions";
import { WEBHOOKS_NAMESPACES } from "@/views/admin/views/core/webhooks/webhook-labels";
import {
  adminWebhookEventsQueryOptions,
  adminWebhooksQueryOptions,
} from "@/views/admin/views/core/webhooks/webhooks-query";

import type { AdminScreenContext } from "../screen";

import { adminIdentityOf } from "../identity";
import { requireAdminPermission } from "../screen";

export const ADMIN_WEBHOOKS_NAMESPACES = WEBHOOKS_NAMESPACES;

export interface AdminWebhooksRouteData {
  description: string;
  title: string;
}

export const loadAdminWebhooksRoute = async ({
  adminAccess,
  queryClient,
  t,
}: AdminScreenContext & {
  t: PluginRouteTranslator;
}): Promise<AdminWebhooksRouteData> => {
  requireAdminPermission(adminAccess, ADMIN_WEBHOOK_PERMISSIONS.view);
  const adminUserId = adminIdentityOf(adminAccess);

  await Promise.all([
    queryClient.query({
      ...adminWebhooksQueryOptions(adminUserId),
      staleTime: "static",
    }),
    queryClient.query({
      ...adminWebhookEventsQueryOptions(adminUserId),
      staleTime: "static",
    }),
  ]);

  return {
    description: t("admin.webhooks.desc"),
    title: t("admin.webhooks.title"),
  };
};
