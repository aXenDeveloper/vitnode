import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_users } from "@/database/users";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { uploadManualUserImage } from "@/lib/manual-user-image";
import { resolveUserImagePolicy, zodUserImageKind } from "@/lib/user-images";
import { fileBody, json } from "@/modules/openapi";

import { assertCanEditAdminTarget } from "../lib/assert-edit-user-permission";
import { parseEntityId, userNotFoundResponse } from "../lib/target-user";

export const uploadUserImageAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.users.canEdit,
  route: {
    method: "post",
    description:
      "Upload a user's avatar or cover on their behalf (Admin only). Replaces the previous image.",
    path: "/{id}/images/{kind}",
    request: {
      params: z.object({
        id: z.string().openapi({ example: "1" }),
        kind: zodUserImageKind.openapi({ example: "avatar" }),
      }),
      body: fileBody,
    },
    responses: {
      200: json(
        z.object({ url: z.string() }),
        "Image stored and attached to the user",
      ),
      400: json(
        z.object({ error: z.string() }),
        "The file failed the size or format rules",
      ),
      403: {
        description: "Access Denied",
      },
      404: userNotFoundResponse,
    },
  },
  handler: async c => {
    const { id, kind } = c.req.valid("param");
    const { file } = c.req.valid("form");

    const userId = parseEntityId(id);
    if (userId === null) {
      return c.json({ error: "User not found" }, 404);
    }

    const [user] = await c
      .get("db")
      .select({ id: core_users.id, roleId: core_users.roleId })
      .from(core_users)
      .where(eq(core_users.id, userId))
      .limit(1);

    if (!user) {
      return c.json({ error: "User not found" }, 404);
    }

    await assertCanEditAdminTarget(c, userId);

    const policy = await resolveUserImagePolicy(c, user, { ignoreAllow: true });

    return await uploadManualUserImage(c, {
      file,
      kind,
      maxBytes: policy[kind].maxBytes,
      userId: user.id,
    });
  },
});
