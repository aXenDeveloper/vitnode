import { z } from "@hono/zod-openapi";
import { and, count, eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import {
  core_profile_field_values,
  core_profile_fields,
} from "@/database/profile-fields";
import { profileFieldDeletedEvent } from "@/events/profile-fields";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import {
  invalidateProfileFieldPages,
  readProfileFieldDefinition,
} from "@/lib/profile-fields/service.server";
import { json } from "@/modules/openapi";

import {
  errorSchema,
  idParams,
  LOCK_PROFILE_FIELDS,
} from "../lib/definition-input";

export const deleteProfileFieldAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.profile_fields.canDelete,
  route: {
    method: "delete",
    path: "/{id}",
    description:
      "Permanently delete an archived custom profile field and every answer to it (Admin only). Archive it first, check `GET /{id}/impact`, and pass the field's full key as `confirmKey`. Cannot be undone",
    request: {
      params: idParams,
      query: z.object({
        confirmKey: z.string().min(1).max(64).openapi({
          example: "custom.website",
        }),
      }),
    },
    responses: {
      200: json(z.object({ answers: z.number().int() }), "Deleted"),
      400: json(errorSchema, "`confirm_mismatch`"),
      403: { description: "Access Denied" },
      404: json(errorSchema, "Profile field not found"),
      409: json(errorSchema, "`not_archived`"),
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const { confirmKey } = c.req.valid("query");
    const db = c.get("db");
    const field = await readProfileFieldDefinition(db, id);
    if (!field) return c.json({ error: "not_found" }, 404);
    if (field.status !== "archived") {
      return c.json({ error: "not_archived" }, 409);
    }
    if (confirmKey !== field.key) {
      return c.json({ error: "confirm_mismatch" }, 400);
    }

    const answers = await db.transaction(async tx => {
      await tx.execute(LOCK_PROFILE_FIELDS);
      const [{ total }] = await tx
        .select({ total: count() })
        .from(core_profile_field_values)
        .where(eq(core_profile_field_values.fieldId, id));
      // Answers go with the definition (`on delete cascade`).
      const [removed] = await tx
        .delete(core_profile_fields)
        .where(
          and(
            eq(core_profile_fields.id, id),
            eq(core_profile_fields.status, "archived"),
          ),
        )
        .returning({ id: core_profile_fields.id });
      if (!removed) return null;
      await writeAuditLog(
        c,
        {
          action: "profile_field.deleted",
          metadata: { answers: total },
          target: { id, label: field.key, type: "profile_field" },
        },
        tx,
      );

      return total;
    });
    if (answers === null) return c.json({ error: "not_archived" }, 409);

    await invalidateProfileFieldPages();
    await c
      .get("events")
      .emit(profileFieldDeletedEvent, { answers, fieldId: id, key: field.key });

    return c.json({ answers }, 200);
  },
});
