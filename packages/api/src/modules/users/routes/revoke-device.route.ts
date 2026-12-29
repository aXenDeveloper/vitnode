import { z } from "@hono/zod-openapi";
import { getCookie } from "hono/cookie";

import { buildRoute } from "@/builders";
import { revokeSessions } from "@/models/session-revoke";
import { findUserDeviceId } from "@/models/user-devices";
import { json } from "@/modules/openapi";
import { requireSignedInUser } from "@/modules/users/passkeys/lib/failure";

export const revokeDeviceRoute = buildRoute({
  termsAcceptance: "exempt",
  route: {
    method: "delete",
    description: "Sign out one of the current user's devices.",
    path: "/devices/{publicId}",
    request: {
      params: z.object({
        publicId: z.string().openapi({ example: "a1b2c3" }),
      }),
    },
    responses: {
      200: {
        description: "Device signed out",
      },
      400: json(
        z.object({ error: z.string() }),
        "Cannot revoke the current device",
      ),
      401: {
        description: "Not signed in",
      },
      404: json(
        z.object({ error: z.string() }),
        "No session of the current user is on that device",
      ),
    },
  },
  handler: async c => {
    const user = requireSignedInUser(c.get("user"));

    const { publicId } = c.req.valid("param");
    const currentPublicId = getCookie(
      c,
      c.get("core").authorization.deviceCookieName,
    );
    if (publicId === currentPublicId) {
      return c.json({ error: "Cannot revoke the current device" }, 400);
    }

    const deviceId = await findUserDeviceId(c, { publicId, userId: user.id });
    if (deviceId === null) {
      return c.json({ error: "Device not found" }, 404);
    }

    await revokeSessions(c, { deviceId, userId: user.id });

    return c.body(null, 200);
  },
});
