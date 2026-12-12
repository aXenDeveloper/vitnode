import type { PluginRouteTranslator } from "@/routing";

import { adminSpamQueryOptions } from "@/views/admin/views/core/moderation/spam/spam-api";
import { ADMIN_SPAM_PERMISSIONS } from "@/views/admin/views/core/shared/admin-permissions";

import type { AdminScreenContext } from "../screen";

import { adminIdentityOf } from "../identity";
import { requireAdminPermission } from "../screen";

export const ADMIN_SPAM_NAMESPACES = [
  "admin.moderation.spam",
  "core.global",
] as const;

export interface AdminSpamRouteData {
  description: string;
  title: string;
}

export const loadAdminSpamRoute = async ({
  adminAccess,
  queryClient,
  t,
}: AdminScreenContext & {
  t: PluginRouteTranslator;
}): Promise<AdminSpamRouteData> => {
  requireAdminPermission(adminAccess, ADMIN_SPAM_PERMISSIONS.view);

  await queryClient.query({
    ...adminSpamQueryOptions(adminIdentityOf(adminAccess)),
    staleTime: "static",
  });

  return {
    description: t("admin.moderation.spam.desc"),
    title: t("admin.moderation.spam.title"),
  };
};
