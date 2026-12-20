import { z } from "@hono/zod-openapi";
import { and, eq, inArray, ne } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_profile_fields } from "@/database/profile-fields";
import { profileFieldReorderedEvent } from "@/events/profile-fields";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { invalidateProfileFieldPages } from "@/lib/profile-fields/service.server";

import { hasExactIds, positionById } from "../../reorder";
import {
  errorSchema,
  json,
  LOCK_PROFILE_FIELDS,
} from "../lib/definition-input";

export const reorderProfileFieldsAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.profile_fields.canManage,
  route: {
    method: "put",
    path: "/reorder",
    description:
      "Order all current fields in the given category. Omit categoryId to reorder the entire list.",
    request: {
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({
              categoryId: z.number().int().positive().optional(),
              ids: z.array(z.number().int()).min(1),
            }),
          },
        },
      },
    },
    responses: {
      200: { description: "Order saved" },
      400: json(errorSchema, "`ids` does not match the current fields"),
      403: { description: "Access Denied" },
    },
  },
  handler: async c => {
    const { ids, categoryId } = c.req.valid("json");
    const saved = await c.get("db").transaction(async tx => {
      await tx.execute(LOCK_PROFILE_FIELDS);
      const current = await tx
        .select({ id: core_profile_fields.id })
        .from(core_profile_fields)
        .where(
          and(
            ne(core_profile_fields.status, "archived"),
            categoryId === undefined
              ? undefined
              : eq(core_profile_fields.categoryId, categoryId),
          ),
        );
      if (!hasExactIds(current, ids)) return false;

      await tx
        .update(core_profile_fields)
        .set({ position: positionById(core_profile_fields.id, ids) })
        .where(inArray(core_profile_fields.id, ids));
      await writeAuditLog(
        c,
        {
          action: "profile_field.reordered",
          metadata: { order: ids },
          target: { type: "profile_field" },
        },
        tx,
      );

      return true;
    });
    if (!saved) return c.json({ error: "mismatch" }, 400);

    await invalidateProfileFieldPages();
    await c.get("events").emit(profileFieldReorderedEvent, { fieldIds: ids });

    return c.body(null, 200);
  },
});
