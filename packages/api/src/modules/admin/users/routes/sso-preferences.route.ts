import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { SsoConnectionModel } from "@/models/sso-connection";
import {
  zodSsoConnectionErrorSchema,
  zodSsoPreferencesSchema,
} from "@/modules/users/sso/connections/connections.schema";
import { ssoConnectionFailure } from "@/modules/users/sso/connections/lib/failure";

import { assertCanEditAdminTarget } from "../lib/assert-edit-user-permission";
import {
  findTargetUserId,
  userNotFoundResponse,
  zodTargetUserParams,
} from "../lib/target-user";

const ssoErrorResponse = (description: string) => ({
  content: {
    "application/json": { schema: zodSsoConnectionErrorSchema },
  },
  description,
});

export const updateUserSsoPreferencesAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.users.canEdit,
  route: {
    method: "put",
    description:
      "Choose which of a user's connected providers each profile field comes from (null keeps it managed manually), and whether signing in through a provider updates those fields (Admin only)",
    path: "/{id}/sso/preferences",
    request: {
      params: zodTargetUserParams,
      body: {
        required: true,
        content: { "application/json": { schema: zodSsoPreferencesSchema } },
      },
    },
    responses: {
      200: {
        content: {
          "application/json": { schema: z.object({ ok: z.literal(true) }) },
        },
        description: "Preferences saved",
      },
      400: ssoErrorResponse(
        "A source or sync provider the user is not connected to",
      ),
      403: {
        description: "Access Denied",
      },
      404: userNotFoundResponse,
      409: ssoErrorResponse(
        "A connection was removed while saving, or `account_held`: the user is on hold",
      ),
    },
  },
  handler: async c => {
    const userId = await findTargetUserId(c, c.req.valid("param").id);
    if (userId === null) {
      return c.json({ error: "User not found" }, 404);
    }

    await assertCanEditAdminTarget(c, userId);

    const { sources, sync } = c.req.valid("json");

    try {
      await new SsoConnectionModel(c).savePreferences({
        sources,
        sync,
        userId,
      });

      return c.json({ ok: true as const }, 200);
    } catch (error) {
      return ssoConnectionFailure(c, error);
    }
  },
});
