import type { AdminNavPluginSource } from "@vitnode/core/lib/plugin";

import { EnvelopeSimpleOpenIcon } from "@phosphor-icons/react/ssr";

import { manifest } from "@/manifest.gen";
import { staffPermissions } from "@/staff-permissions";

/** AdminCP discovers this entry only in installations using Invitations. */
export const adminNav = {
  pluginId: manifest.id,
  admin: {
    nav: [
      {
        id: "invitations",
        href: "/admin/invitations",
        icon: <EnvelopeSimpleOpenIcon aria-hidden weight="duotone" />,
        permission: staffPermissions.admin.invitations.canManage,
      },
    ],
  },
} satisfies AdminNavPluginSource;
