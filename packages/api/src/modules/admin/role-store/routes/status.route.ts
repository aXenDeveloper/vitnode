import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { roleStoreProviders } from "@/lib/role-store";
import { json } from "@/modules/moderation/moderation.schema";

export const roleStoreStatusAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.roles.canView,
  route: {
    method: "get",
    path: "/status",
    description:
      "Whether the role store is available: it needs at least one configured payment provider (Admin only)",
    responses: {
      200: json(
        z.object({
          enabled: z.boolean(),
          providers: z.array(
            z.object({ id: z.string(), name: z.string(), type: z.string() }),
          ),
        }),
        "Role store status",
      ),
      403: { description: "Access Denied" },
    },
  },
  handler: c => {
    const providers = roleStoreProviders(c);

    return c.json({ enabled: providers.length > 0, providers }, 200);
  },
});
