import { z } from "zod";

import { buildRoute } from "@/builders";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { reconcileNotifications } from "@/models/notifications/admin";
import { json, jsonBody } from "@/modules/openapi";

export const reconcileNotificationCountsRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.notifications.canManage,
  route: {
    method: "post",
    description:
      "Compare stored unread counts with the inbox and, unless dryRun, fix the ones that drifted.",
    path: "/reconcile",
    request: {
      body: jsonBody(
        z.object({
          dryRun: z.boolean().default(true),
          userId: z.number().int().positive().optional(),
        }),
      ),
    },
    responses: {
      200: json(
        z.object({ corrected: z.number(), mismatched: z.number() }),
        "Reconciliation result",
      ),
      403: { description: "Access Denied" },
    },
  },
  handler: async c =>
    c.json(await reconcileNotifications(c, c.req.valid("json"))),
});
