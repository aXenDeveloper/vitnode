import { z } from "zod";

import { buildRoute } from "@/builders";
import { resolveStaffPermissions } from "@/lib/check-staff-permission";
import { json } from "@/modules/openapi";

export const permissionsRoute = buildRoute({
  route: {
    method: "get",
    description:
      "Get the current user's effective moderator permissions (public site)",
    path: "/permissions",
    responses: {
      200: json(
        z.object({
          root: z.boolean(),
          permissions: z.array(
            z.object({
              plugin: z.string(),
              module: z.string(),
              permission: z.string(),
              scope: z
                .discriminatedUnion("mode", [
                  z.object({ family: z.string(), mode: z.literal("all") }),
                  z.object({
                    family: z.string(),
                    mode: z.literal("selected"),
                    ids: z.array(z.string()),
                  }),
                ])
                .optional(),
            }),
          ),
        }),
        "Effective moderator permissions",
      ),
    },
  },
  handler: async c => {
    const user = c.get("user");
    if (!user) {
      return c.json({ root: false, permissions: [] }, 200);
    }

    const permissions = await resolveStaffPermissions(c, {
      type: "moderator",
      user,
    });

    return c.json(permissions, 200);
  },
});
