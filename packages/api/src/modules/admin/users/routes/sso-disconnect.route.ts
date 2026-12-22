import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { SsoConnectionModel } from "@/models/sso-connection";
import {
  zodSsoConnectionErrorSchema,
  zodSsoProviderIdParam,
} from "@/modules/users/sso/connections/connections.schema";
import { ssoConnectionFailure } from "@/modules/users/sso/connections/lib/failure";

import { assertCanEditAdminTarget } from "../lib/assert-edit-user-permission";
import {
  findTargetUserId,
  userNotFoundResponse,
  zodTargetUserParams,
} from "../lib/target-user";

export const disconnectUserSsoAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.users.canEdit,
  route: {
    method: "delete",
    description:
      "Remove a user's connection to a provider and its profile sync settings. Refused when it is the account's last way to sign in, and while the account is on hold. Does not revoke anything at the provider (Admin only)",
    path: "/{id}/sso/{providerId}",
    request: {
      params: zodTargetUserParams.extend({
        providerId: zodSsoProviderIdParam,
      }),
    },
    responses: {
      200: {
        content: {
          "application/json": { schema: z.object({ ok: z.literal(true) }) },
        },
        description: "Connection removed",
      },
      403: {
        description: "Access Denied",
      },
      404: {
        ...userNotFoundResponse,
        description: "User not found, or not connected to the provider",
      },
      409: {
        content: {
          "application/json": { schema: zodSsoConnectionErrorSchema },
        },
        description:
          "`last_sign_in_method`: the account's last way to sign in. `account_held`: the user is on hold, and disconnecting would free the provider account",
      },
    },
  },
  handler: async c => {
    const { id, providerId } = c.req.valid("param");
    const userId = await findTargetUserId(c, id);
    if (userId === null) {
      return c.json({ error: "User not found" }, 404);
    }

    await assertCanEditAdminTarget(c, userId);

    try {
      await new SsoConnectionModel(c).disconnect({ providerId, userId });

      return c.json({ ok: true as const }, 200);
    } catch (error) {
      return ssoConnectionFailure(c, error);
    }
  },
});
