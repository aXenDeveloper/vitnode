import type { AdminNavPluginSource } from "@vitnode/core/lib/plugin";

import { GraduationCapIcon } from "@phosphor-icons/react/ssr";

import { manifest } from "@/manifest.gen";
import { staffPermissions } from "@/staff-permissions";

/** Course workspace. The API additionally guards each grading and reporting action. */
export const adminNav = {
  pluginId: manifest.id,
  admin: {
    nav: [
      {
        href: "/admin/courses",
        icon: <GraduationCapIcon aria-hidden weight="duotone" />,
        id: "courses",
        permission: staffPermissions.admin.courses.manage,
      },
    ],
  },
} satisfies AdminNavPluginSource;
