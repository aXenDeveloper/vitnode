import { z } from "zod";

import { buildRoute } from "@/builders";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { retryNotificationDelivery } from "@/models/notifications/admin";
import { json } from "@/modules/openapi";

export const retryNotificationDeliveryRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.notifications.canManage,
  route: {
    method: "post",
    description:
      "Retry a failed email delivery with the same idempotency key and the same notifications.",
    path: "/deliveries/{id}/retry",
    request: { params: z.object({ id: z.coerce.number().int().positive() }) },
    responses: {
      200: json(z.object({ success: z.boolean() }), "Queued for retry"),
      403: { description: "Access Denied" },
      409: { description: "The delivery has not failed" },
    },
  },
  handler: async c => {
    await retryNotificationDelivery(c, c.req.valid("param").id);

    return c.json({ success: true });
  },
});
