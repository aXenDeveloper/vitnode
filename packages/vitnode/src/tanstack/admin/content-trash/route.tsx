import type { PluginRouteTranslator } from "@/routing";
import type { AdminContentTrashParams } from "@/views/admin/views/core/content/recycle-bin/trash-query";

import {
  adminContentTrashQueryOptions,
  adminContentTrashTypesQueryOptions,
} from "@/views/admin/views/core/content/recycle-bin/trash-query";

import type { AdminScreenContext } from "../screen";

import { adminIdentityOf } from "../identity";
import { requireAdminPermission } from "../screen";

export { ADMIN_CONTENT_TRASH_NAMESPACES } from "../namespaces";

/** What {@link loadAdminContentTrashRoute} returns, and therefore what `head` receives. */
export interface AdminContentTrashRouteData {
  description: string;
  params: AdminContentTrashParams;
  title: string;
}

/** The core permission module the bin is gated on. */
export const CONTENT_TRASH_MODULE = "content_recycle_bin";

/**
 * `/admin/core/content/recycle-bin`: requires the bin's `can_view`, then warms
 * the page and the filter options before the screen renders.
 */
export const loadAdminContentTrashRoute = async ({
  adminAccess,
  params,
  queryClient,
  t,
}: AdminScreenContext & {
  params: AdminContentTrashParams;
  t: PluginRouteTranslator;
}): Promise<AdminContentTrashRouteData> => {
  requireAdminPermission(adminAccess, {
    module: CONTENT_TRASH_MODULE,
    permission: "can_view",
  });
  const adminUserId = adminIdentityOf(adminAccess);

  await Promise.all([
    queryClient.query({
      ...adminContentTrashQueryOptions({ adminUserId, params }),
      staleTime: "static",
    }),
    queryClient.query({
      ...adminContentTrashTypesQueryOptions({ adminUserId }),
      staleTime: "static",
    }),
  ]);

  return {
    description: t("admin.content_trash.desc"),
    params,
    title: t("admin.content_trash.title"),
  };
};
