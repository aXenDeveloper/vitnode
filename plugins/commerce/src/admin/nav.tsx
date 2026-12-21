import type { AdminNavPluginSource } from "@vitnode/core/lib/plugin";

import { PackageIcon, StorefrontIcon } from "@phosphor-icons/react/ssr";

import { manifest } from "../manifest.gen";
import { admin } from "../staff-permissions";
export const adminNav = {
  pluginId: manifest.id,
  admin: {
    nav: [
      {
        id: "products",
        href: "/admin/commerce/products",
        icon: <PackageIcon aria-hidden weight="duotone" />,
        permission: admin.canCatalog,
      },
      {
        id: "settings",
        href: "/admin/commerce",
        icon: <StorefrontIcon aria-hidden weight="duotone" />,
        permission: admin.canView,
      },
    ],
  },
} satisfies AdminNavPluginSource;
