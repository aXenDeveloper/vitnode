import type { AdminNavPluginSource } from "@vitnode/core/lib/plugin";

import { MedalIcon } from "@phosphor-icons/react/ssr";

import { manifest } from "@/manifest.gen";
import { staffPermissions } from "@/staff-permissions";

export const adminNav = {
  pluginId: manifest.id,
  admin: {
    nav: [
      {
        id: "badges",
        href: "/admin/achievements",
        icon: <MedalIcon aria-hidden weight="duotone" />,
        permission: staffPermissions.admin.badges.canManage,
      },
    ],
  },
} satisfies AdminNavPluginSource;
