import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { ROLE_GRANT_SLOTS } from "@/lib/shared/role-automation";
import { RoleGrantsModel } from "@/models/role-grants";
import { assertCanChangeSanctionedMembership } from "@/modules/admin/roles/lib/role-sanctions";
import {
  assertCanAssignRoles,
  assertCanEditAdminTarget,
} from "@/modules/admin/users/lib/assert-edit-user-permission";
import { errorSchema, json } from "@/modules/moderation/moderation.schema";

import { grantErrorResponse } from "../lib/grant-error";
import { zodGrantDays } from "../role-grants.schema";

export const createRoleGrantAdminRoute = buildRoute({
  adminStaffPermission:
    coreStaffPermissions.admin.roles.canManageTemporaryRoles,
  route: {
    method: "post",
    path: "/",
    description:
      "Give a member a role for a limited time, or add time to the one they have (Admin only)",
    request: {
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z
              .object({
                days: zodGrantDays.optional(),
                expiresAt: z.coerce.date().optional(),
                note: z.string().trim().max(500).nullable().optional(),
                replacePrimary: z.boolean().optional(),
                roleId: z.number().int().positive(),
                slot: z.enum(ROLE_GRANT_SLOTS),
                userId: z.number().int().positive(),
              })
              .refine(
                body =>
                  (body.days === undefined) !== (body.expiresAt === undefined),
                { message: "Give either days or expiresAt" },
              ),
          },
        },
      },
    },
    responses: {
      201: json(
        z.object({
          expiresAt: z.date().nullable(),
          extended: z.boolean(),
          grantId: z.number(),
        }),
        "Role granted or extended",
      ),
      400: json(errorSchema, "Invalid role or end date"),
      403: { description: "Access Denied" },
      404: json(errorSchema, "User not found"),
      409: json(
        errorSchema,
        "The member already holds the role, or another temporary primary role is running",
      ),
    },
  },
  handler: async c => {
    const body = c.req.valid("json");
    await assertCanEditAdminTarget(c, body.userId);
    await assertCanAssignRoles(c, [body.roleId]);
    const grants = new RoleGrantsModel(c);
    await assertCanChangeSanctionedMembership(c, {
      ...(await grants.previewGrant(body)),
      userId: body.userId,
    });

    try {
      const result = await grants.grant({
        createdById: c.get("admin")?.user.id ?? null,
        days: body.days,
        expiresAt: body.expiresAt,
        note: body.note ?? null,
        replacePrimary: body.replacePrimary,
        roleId: body.roleId,
        slot: body.slot,
        source: "admin",
        userId: body.userId,
      });

      return c.json(result, 201);
    } catch (error) {
      return grantErrorResponse(c, error);
    }
  },
});
