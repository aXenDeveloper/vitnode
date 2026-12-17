import { HTTPException } from "hono/http-exception";
import { z } from "zod";

import { buildRoute } from "@/builders";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { DeviceModel } from "@/models/device";
import { sendTestPush } from "@/models/notifications/push-delivery";
import { isPushConfigured } from "@/models/notifications/shared";

export const sendTestPushDebugAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.system.canTestPush,
  route: {
    method: "post",
    description:
      "Send a test push to the administrator's own browser, to check that web push is configured. Push must be on in this browser (Settings -> Notifications).",
    path: "/send-test-push",
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({ removed: z.number(), sent: z.number() }),
          },
        },
        description:
          "The push services' answers: `sent` accepted, `removed` expired subscriptions",
      },
      400: { description: "Push is not configured" },
      403: { description: "Access Denied" },
      404: { description: "Push is not on in this browser" },
    },
  },
  handler: async c => {
    const admin = c.get("admin");
    if (!admin) throw new HTTPException(403, { message: "Access Denied" });
    if (!isPushConfigured(c)) {
      throw new HTTPException(400, { message: "Push is not configured" });
    }
    const device = await new DeviceModel(c).getExistingDeviceId();
    const result = device
      ? await sendTestPush(c, {
          deviceId: device.id,
          language: admin.user.language,
          userId: admin.user.id,
        })
      : null;
    if (!result || result.subscriptions === 0) {
      return c.json({ error: "push_not_on_this_device" }, 404);
    }

    return c.json({ removed: result.removed, sent: result.sent }, 200);
  },
});
