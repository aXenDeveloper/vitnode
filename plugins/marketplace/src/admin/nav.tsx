import type { AdminNavPluginSource } from "@vitnode/core/lib/plugin";

import { StorefrontIcon, CoinsIcon } from "@phosphor-icons/react/ssr";

import { manifest } from "../manifest.gen";
import { staffPermissions } from "../staff-permissions";
/** Marketplace review and financial controls can be assigned separately. */
export const adminNav = {
  pluginId: manifest.id,
  admin: {
    nav: [
      {
        id: "review",
        href: "/admin/marketplace",
        icon: <StorefrontIcon aria-hidden weight="duotone" />,
        permission: staffPermissions.admin.marketplace.canManage,
      },
      {
        id: "finance",
        href: "/admin/marketplace/finance",
        icon: <CoinsIcon aria-hidden weight="duotone" />,
        permission: staffPermissions.admin.finance.canManage,
      },
    ],
  },
} satisfies AdminNavPluginSource;
