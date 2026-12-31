import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { removeUserImage, zodUserImageKind } from "@/lib/user-images";
import { SsoConnectionModel } from "@/models/sso-connection";

import { assertCanEditAdminTarget } from "../lib/assert-edit-user-permission";
import {
  findTargetUserId,
  USER_NOT_FOUND,
  userNotFoundResponse,
} from "../lib/target-user";

export const deleteUserImageAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.users.canEdit,
  route: {
    method: "delete",
    description: "Remove a user's avatar or cover (Admin only).",
    path: "/{id}/images/{kind}",
    request: {
      params: z.object({
        id: z.string().openapi({ example: "1" }),
        kind: zodUserImageKind.openapi({ example: "avatar" }),
      }),
    },
    responses: {
      200: {
        description: "Image removed",
      },
      403: {
        description: "Access Denied",
      },
      404: userNotFoundResponse,
    },
  },
  handler: async c => {
    const { id, kind } = c.req.valid("param");

    const userId = await findTargetUserId(c, id);
    if (userId === null) return c.json(USER_NOT_FOUND, 404);

    await assertCanEditAdminTarget(c, userId);
    if (kind === "avatar") {
      await new SsoConnectionModel(c).clearSourcesAfterManualEdit({
        fields: ["avatar"],
        userId,
      });
    }
    await removeUserImage(c, { kind, userId });

    return c.body(null, 200);
  },
});
