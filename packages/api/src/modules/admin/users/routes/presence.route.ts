import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { UserPresenceModel } from "@/models/user-presence";
import { json } from "@/modules/openapi";
import {
  presenceResponseHeaders,
  zodPresenceUserId,
  zodUserPresence,
} from "@/modules/users/presence.schema";

import { userNotFoundResponse } from "../lib/target-user";

export const presenceUserAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.users.canView,
  route: {
    method: "get",
    description:
      "A member's online status and last activity for the AdminCP. A member browsing anonymously reads as `hidden` unless the admin also holds `users:can_view_hidden_presence`.",
    path: "/{id}/presence",
    request: {
      params: z.object({ id: zodPresenceUserId }),
    },
    responses: {
      200: json(zodUserPresence, "Presence"),
      403: { description: "Access Denied" },
      404: userNotFoundResponse,
    },
  },
  handler: async c => {
    const userId = Number(c.req.valid("param").id);
    const presence = await new UserPresenceModel(c).get({
      userId,
      viewer: { type: "admin", user: c.get("admin")?.user ?? null },
    });

    if (!presence) {
      return c.json({ error: "User not found" }, 404, presenceResponseHeaders);
    }

    return c.json(presence, 200, presenceResponseHeaders);
  },
});
