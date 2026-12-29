import type { AdminNavPluginSource } from "@vitnode/core/lib/plugin";

import { BookOpenIcon, GitBranchIcon } from "@phosphor-icons/react/ssr";

import { manifest } from "@/manifest.gen";
import { staffPermissions } from "@/staff-permissions";

/** Kept separate from the editor bundle so the AdminCP shell only loads two links. */
export const adminNav = {
  pluginId: manifest.id,
  admin: {
    nav: [
      {
        id: "pages",
        href: "/admin/docs/pages",
        icon: <BookOpenIcon aria-hidden weight="duotone" />,
        permission: staffPermissions.admin.pages.canView,
      },
      {
        id: "sources",
        href: "/admin/docs/sources",
        icon: <GitBranchIcon aria-hidden weight="duotone" />,
        permission: staffPermissions.admin.pages.canView,
      },
    ],
  },
} satisfies AdminNavPluginSource;
