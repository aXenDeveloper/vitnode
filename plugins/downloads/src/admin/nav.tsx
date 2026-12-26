import type { AdminNavPluginSource } from "@vitnode/core/lib/plugin";

import { PackageIcon } from "@phosphor-icons/react/ssr";

import { manifest } from "../manifest.gen";
import { staffPermissions } from "../staff-permissions";

/** Only staff with resource management access see the Downloads section. */
export const adminNav = {
  pluginId: manifest.id,
  admin: {
    nav: [
      {
        id: "resources",
        href: "/admin/downloads",
        icon: <PackageIcon aria-hidden weight="duotone" />,
        permission: staffPermissions.admin.resources.canManage,
      },
    ],
  },
} satisfies AdminNavPluginSource;
