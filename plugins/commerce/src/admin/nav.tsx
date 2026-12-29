import type { AdminNavPluginSource } from "@vitnode/core/lib/plugin";

import { ReceiptIcon, UsersIcon } from "@phosphor-icons/react/ssr";
import { PackageIcon, StorefrontIcon } from "@phosphor-icons/react/ssr";

import { manifest } from "../manifest.gen";
import { admin } from "../staff-permissions";
export const adminNav = {
  pluginId: manifest.id,
  admin: {
    nav: [
      {
        id: "customers",
        href: "/admin/commerce/customers",
        icon: <UsersIcon aria-hidden weight="duotone" />,
        permission: admin.canOrders,
      },
      {
        id: "orders",
        href: "/admin/commerce/orders",
        icon: <ReceiptIcon aria-hidden weight="duotone" />,
        permission: admin.canOrders,
      },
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
