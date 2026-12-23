import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_users_role_grants } from "@/database/users";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { ROLE_GRANT_END_REASONS } from "@/lib/shared/role-automation";
import {
  RoleGrantError,
  RoleGrantsModel,
  type RoleMembershipChange,
} from "@/models/role-grants";
import { assertCanChangeSanctionedMembership } from "@/modules/admin/roles/lib/role-sanctions";
import { assertCanEditAdminTarget } from "@/modules/admin/users/lib/assert-edit-user-permission";
import { errorSchema, json } from "@/modules/moderation/moderation.schema";

import { grantErrorResponse } from "../lib/grant-error";
import { grantIdParams, zodGrantExpiry } from "../role-grants.schema";

const errorResponses = {
  400: json(errorSchema, "Invalid end date"),
  403: { description: "Access Denied" },
  404: json(errorSchema, "Grant not found"),
  409: json(errorSchema, "The grant already ended"),
};

const assertCanEditGrantOwner = async (
  c: Parameters<typeof assertCanEditAdminTarget>[0],
  grantId: number,
  /** What the request does to their roles, now or when the new end comes. */
  preview: () => Promise<RoleMembershipChange>,
): Promise<void> => {
  const [grant] = await c
    .get("db")
    .select({ userId: core_users_role_grants.userId })
    .from(core_users_role_grants)
    .where(eq(core_users_role_grants.id, grantId))
    .limit(1);
  if (!grant) throw new RoleGrantError("grant_not_found");
  await assertCanEditAdminTarget(c, grant.userId);
  await assertCanChangeSanctionedMembership(c, {
    ...(await preview()),
    userId: grant.userId,
  });
};

export const extendRoleGrantAdminRoute = buildRoute({
  adminStaffPermission:
    coreStaffPermissions.admin.roles.canManageTemporaryRoles,
  route: {
    method: "post",
    path: "/{id}/extend",
    description:
      "Add days to a running temporary role, or move its end date (Admin only)",
    request: {
      params: grantIdParams,
      body: {
        required: true,
        content: { "application/json": { schema: zodGrantExpiry } },
      },
    },
    responses: {
      200: json(z.object({ expiresAt: z.date() }), "Grant extended"),
      ...errorResponses,
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");

    try {
      const grants = new RoleGrantsModel(c);
      await assertCanEditGrantOwner(
        c,
        id,
        async () => await grants.previewExtend(id, body),
      );
      const result = await grants.extend(id, body);

      return c.json(result, 200);
    } catch (error) {
      return grantErrorResponse(c, error);
    }
  },
});

export const endRoleGrantAdminRoute = buildRoute({
  adminStaffPermission:
    coreStaffPermissions.admin.roles.canManageTemporaryRoles,
  route: {
    method: "post",
    path: "/{id}/end",
    description:
      "End a temporary role now (`revoked`, the previous role comes back) or keep the role for good (`permanent`) (Admin only)",
    request: {
      params: grantIdParams,
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({ keep: z.boolean().default(false) }),
          },
        },
      },
    },
    responses: {
      200: json(
        z.object({
          endReason: z.enum(ROLE_GRANT_END_REASONS),
          restoredRoleId: z.number().nullable(),
        }),
        "Grant ended",
      ),
      ...errorResponses,
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const { keep } = c.req.valid("json");

    try {
      const grants = new RoleGrantsModel(c);
      await assertCanEditGrantOwner(
        c,
        id,
        async () =>
          await (keep ? grants.previewKeep(id) : grants.previewEnd(id)),
      );
      const result = await grants.end(id, {
        endedById: c.get("admin")?.user.id ?? null,
        reason: keep ? "permanent" : "revoked",
      });
      if (!result) throw new RoleGrantError("grant_ended");

      return c.json(result, 200);
    } catch (error) {
      return grantErrorResponse(c, error);
    }
  },
});
