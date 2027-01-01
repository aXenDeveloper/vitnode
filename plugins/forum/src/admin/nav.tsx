import type { AdminNavPluginSource } from "@vitnode/core/lib/plugin";

import {
  BookmarkSimpleIcon,
  TreeStructureIcon,
} from "@phosphor-icons/react/ssr";

import { forumContainers } from "@/content/forums";
import { manifest } from "@/manifest.gen";
import { staffPermissions } from "@/staff-permissions";

export const forumForumsNav = {
  definition: forumContainers,
  icon: <TreeStructureIcon aria-hidden weight="duotone" />,
};

export const adminNav = {
  pluginId: manifest.id,
  containers: [forumForumsNav],
  admin: {
    nav: [
      {
        id: "prefixes",
        href: "/admin/forum/prefixes",
        icon: <BookmarkSimpleIcon aria-hidden weight="duotone" />,
        permission: staffPermissions.admin.prefixes.canView,
      },
    ],
  },
} satisfies AdminNavPluginSource;
