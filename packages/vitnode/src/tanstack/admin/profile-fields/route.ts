import type { PluginRouteTranslator } from "@/routing";

import { ADMIN_PROFILE_FIELD_PERMISSIONS } from "@/views/admin/views/core/shared/admin-permissions";

import type { AdminScreenContext } from "../screen";

import { adminIdentityOf } from "../identity";
import { requireAdminPermission } from "../screen";
import { adminProfileFieldsQuery } from "./query";

export { ADMIN_PROFILE_FIELDS_NAMESPACES } from "../namespaces";

export interface AdminProfileFieldsRouteData {
  description: string;
  title: string;
}

export const loadAdminProfileFieldsRoute = async ({
  adminAccess,
  queryClient,
  t,
}: AdminScreenContext & {
  t: PluginRouteTranslator;
}): Promise<AdminProfileFieldsRouteData> => {
  requireAdminPermission(adminAccess, ADMIN_PROFILE_FIELD_PERMISSIONS.view);

  await queryClient.query({
    ...adminProfileFieldsQuery(adminIdentityOf(adminAccess), "current"),
    staleTime: "static",
  });

  return {
    description: t("admin.profile_fields.desc"),
    title: t("admin.profile_fields.title"),
  };
};
