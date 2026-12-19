import type { PluginRouteTranslator } from "@/routing";

import { adminCookieConsentQueryOptions } from "@/views/admin/views/core/system/cookies/cookies-query";

import type { AdminScreenContext } from "../screen";

import { requireAdminPermission } from "../screen";
import { hasAdminPermission } from "../state";

/** Messages of AdminCP → System → Cookies & privacy. */
export { ADMIN_COOKIES_NAMESPACES } from "../namespaces";

export interface AdminCookiesRouteData {
  canManage: boolean;
  description: string;
  title: string;
}

/**
 * The Cookies & privacy screen's loader: `cookie_consent.can_view`, then the
 * saved settings and the integration registry. Saving also needs
 * `cookie_consent.can_manage`.
 */
export const loadAdminCookiesRoute = async ({
  adminAccess,
  queryClient,
  t,
}: AdminScreenContext & {
  t: PluginRouteTranslator;
}): Promise<AdminCookiesRouteData> => {
  requireAdminPermission(adminAccess, {
    module: "cookie_consent",
    permission: "can_view",
  });
  await queryClient.query({
    ...adminCookieConsentQueryOptions(),
    staleTime: "static",
  });

  return {
    canManage: hasAdminPermission(adminAccess, {
      module: "cookie_consent",
      permission: "can_manage",
    }),
    description: t("admin.system.cookies.desc"),
    title: t("admin.system.cookies.title"),
  };
};
