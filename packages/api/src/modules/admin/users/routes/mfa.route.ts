import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { countRecoveryCodesLeft, findMfa } from "@/models/mfa";

import {
  findTargetUserId,
  USER_NOT_FOUND,
  userNotFoundResponse,
  zodTargetUserParams,
} from "../lib/target-user";

export const userMfaAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.users.canView,
  route: {
    method: "get",
    description:
      "A user's two-factor sign-in: since when it is on and how many recovery codes are left. Never the secret or the codes (Admin only)",
    path: "/{id}/mfa",
    request: { params: zodTargetUserParams },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({
              enabledAt: z.date().nullable(),
              recoveryCodesLeft: z.number().int(),
            }),
          },
        },
        description: "Two-factor status",
      },
      404: userNotFoundResponse,
    },
  },
  handler: async c => {
    const userId = await findTargetUserId(c, c.req.valid("param").id);
    if (userId === null) return c.json(USER_NOT_FOUND, 404);

    const enabledAt = (await findMfa(c, userId))?.enabledAt ?? null;

    return c.json(
      {
        enabledAt,
        recoveryCodesLeft: enabledAt
          ? await countRecoveryCodesLeft(c, userId)
          : 0,
      },
      200,
    );
  },
});
