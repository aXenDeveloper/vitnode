import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { SANCTION_TYPES } from "@/lib/moderation/warnings";
import { json } from "@/modules/moderation/moderation.schema";

import { readRoleDeletionImpact } from "../lib/role-deletion";

const sanctionTypes = z.array(z.enum(SANCTION_TYPES));

export const roleDeletionImpactAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.roles.canDelete,
  route: {
    method: "get",
    description:
      "What deleting a role would do to its members' restrictions when they move to `moveToRoleId`, and whether this admin may do it. The delete checks it all again (Admin only)",
    path: "/{id}/deletion-impact",
    request: {
      params: z.object({
        id: z.coerce.number().int().positive().openapi({ example: 5 }),
      }),
      query: z.object({
        moveToRoleId: z.coerce.number().int().positive().optional(),
      }),
    },
    responses: {
      200: json(
        z.object({
          /** `false` when the delete would answer `403` over restrictions. */
          allowed: z.boolean(),
          /** Restrictions that end with the role. */
          ended: sanctionTypes,
          /** Restrictions its members get from the role they move to. */
          gained: sanctionTypes,
          /** How many members get them. Root members inherit none. */
          gainedCount: z.number().int(),
        }),
        "The effect on restrictions",
      ),
      403: { description: "Access Denied" },
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const { moveToRoleId } = c.req.valid("query");

    return c.json(
      await readRoleDeletionImpact(c, {
        roleId: id,
        targetRoleId: moveToRoleId ?? null,
      }),
      200,
      { "Cache-Control": "private, no-store" },
    );
  },
});
