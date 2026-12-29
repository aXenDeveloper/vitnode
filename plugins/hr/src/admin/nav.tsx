import type { AdminNavPluginSource } from "@vitnode/core/lib/plugin";

import { CalendarCheckIcon } from "@phosphor-icons/react/ssr";

import { manifest } from "../manifest.gen";
import { permissions } from "../staff-permissions";
export const adminNav = {
  pluginId: manifest.id,
  admin: {
    nav: [
      {
        id: "workforce",
        href: "/admin/hr",
        icon: <CalendarCheckIcon weight="duotone" aria-hidden />,
        permission: permissions.admin.workforce.canManage,
      },
    ],
  },
} satisfies AdminNavPluginSource;
