import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import { json } from "@/modules/openapi";
import {
  readMfaStatus,
  zodMfaStatus,
} from "@/modules/users/mfa/routes/status.route";

export const ownMfaStatusAdminRoute = buildRoute({
  route: {
    method: "get",
    description:
      "The signed-in admin's own two-factor sign-in, and whether the AdminCP requires it.",
    path: "/",
    responses: {
      200: json(zodMfaStatus, "Two-factor status"),
      403: { description: "Access Denied" },
    },
  },
  handler: async c => {
    const user = c.get("admin")?.user;
    if (!user) throw new HTTPException(403);

    return c.json(await readMfaStatus(c, { admin: true, user }), 200);
  },
});
