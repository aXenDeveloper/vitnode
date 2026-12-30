import type { AdminNavPluginSource } from "@vitnode/core/lib/plugin";

import { GearIcon, ProhibitIcon } from "@phosphor-icons/react/ssr";

import { manifest } from "@/manifest.gen";
import { staffPermissions } from "@/staff-permissions";

/** AdminCP → Chats. Settings and restrictions only: there is no staff inbox. */
export const adminNav = {
  admin: {
    nav: [
      {
        href: "/admin/chats",
        icon: <GearIcon aria-hidden weight="duotone" />,
        id: "settings",
        permission: staffPermissions.admin.settings.canView,
      },
      {
        href: "/admin/chats/restrictions",
        icon: <ProhibitIcon aria-hidden weight="duotone" />,
        id: "restrictions",
        permission: staffPermissions.admin.restrictions.canView,
      },
    ],
  },
  pluginId: manifest.id,
} satisfies AdminNavPluginSource;
