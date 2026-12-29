import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { readProfileFieldDefinition } from "@/lib/profile-fields/service.server";
import { json } from "@/modules/openapi";

import { answerCounts, errorSchema, idParams } from "../lib/definition-input";

export const profileFieldImpactAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.profile_fields.canView,
  route: {
    method: "get",
    path: "/{id}/impact",
    description:
      "How many members' answers a destructive change to this field would affect (Admin only). Counts only, never answers",
    request: { params: idParams },
    responses: {
      200: json(
        z.object({
          answers: z.number().int(),
          key: z.string(),
          status: z.string(),
        }),
        "Impact",
      ),
      403: { description: "Access Denied" },
      404: json(errorSchema, "Profile field not found"),
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const db = c.get("db");
    const field = await readProfileFieldDefinition(db, id);
    if (!field) return c.json({ error: "not_found" }, 404);

    return c.json(
      {
        answers: (await answerCounts(db, [id])).get(id) ?? 0,
        key: field.key,
        status: field.status,
      },
      200,
    );
  },
});
