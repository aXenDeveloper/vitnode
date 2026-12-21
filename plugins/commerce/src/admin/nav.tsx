import type { AdminNavPluginSource } from "@vitnode/core/lib/plugin";

import { StorefrontIcon } from "@phosphor-icons/react/ssr";

import { manifest } from "../manifest.gen";
import { admin } from "../staff-permissions";
export const adminNav = {
  pluginId: manifest.id,
  admin: {
    nav: [
      {
        id: "settings",
        href: "/admin/commerce",
        icon: <StorefrontIcon aria-hidden weight="duotone" />,
        permission: admin.canView,
      },
    ],
  },
} satisfies AdminNavPluginSource;
