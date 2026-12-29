import { createTranslator } from "use-intl";

import type { AdminScreenContext } from "../screen";

import { intlQueryOptions } from "../../i18n/query";
import { adminIdentityOf } from "../identity";
import { hasAdminPermission } from "../state";
import { dashboardLayoutQuery } from "./query";

/**
 * `/admin/core` - the AdminCP dashboard, as everything a TanStack Start route
 * needs and nothing a route owns.
 */

export const DASHBOARD_VIEW_PERMISSION = {
  plugin: "@vitnode/core",
  module: "dashboard",
  permission: "can_view",
} as const;

export const ADMIN_DASHBOARD_NAMESPACES = [
  "admin.dashboard",
  "admin.global",
  "core.global",
] as const;

export interface AdminDashboardRouteData {
  /** The page title, translated. */
  title: string;
  /** The running VitNode version, or `undefined` outside a granted session. */
  vitnodeVersion?: string;
}

/** The dashboard route's loader: warms its messages and the admin's saved layout, and returns the page title and the running version. */
export const loadAdminDashboardRoute = async ({
  adminAccess,
  locale,
  queryClient,
}: AdminScreenContext): Promise<AdminDashboardRouteData> => {
  const canView = hasAdminPermission(adminAccess, DASHBOARD_VIEW_PERMISSION);
  const adminUserId = adminIdentityOf(adminAccess);

  const [intl] = await Promise.all([
    queryClient.query({
      ...intlQueryOptions({ locale, namespaces: ADMIN_DASHBOARD_NAMESPACES }),
      staleTime: "static",
    }),
    canView &&
      queryClient.query({
        ...dashboardLayoutQuery(adminUserId),
        staleTime: "static",
      }),
  ]);

  const t = createTranslator({ locale, messages: intl.messages }) as (
    key: string,
  ) => string;

  return {
    title: t("admin.global.nav.dashboard"),
    vitnodeVersion:
      adminAccess.status === "granted"
        ? adminAccess.session.vitnode_version
        : undefined,
  };
};

/** A plugin's widgets, as a browser-side registry carries them. */
