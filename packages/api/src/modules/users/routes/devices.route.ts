import { getCookie } from "hono/cookie";
import { z } from "zod";

import { buildRoute } from "@/builders";
import { listUserDevices, zodUserDeviceSchema } from "@/models/user-devices";
import { json } from "@/modules/openapi";
import { requireSignedInUser } from "@/modules/users/passkeys/lib/failure";

export const listDevicesRoute = buildRoute({
  route: {
    method: "get",
    description:
      "List the devices the current user is signed in on, with a session of either kind.",
    path: "/devices",
    responses: {
      200: json(
        z.object({
          devices: z.array(
            zodUserDeviceSchema.extend({ isCurrent: z.boolean() }),
          ),
        }),
        "List of the current user's devices",
      ),
      401: {
        description: "Not signed in",
      },
    },
  },
  handler: async c => {
    const user = requireSignedInUser(c.get("user"));

    const currentPublicId = getCookie(
      c,
      c.get("core").authorization.deviceCookieName,
    );

    const devices = await listUserDevices(c, user.id);

    return c.json({
      devices: devices.map(device => ({
        ...device,
        isCurrent: device.publicId === currentPublicId,
      })),
    });
  },
});
