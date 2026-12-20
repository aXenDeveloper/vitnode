import { z } from "@hono/zod-openapi";
import { count, eq, max } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_profile_fields } from "@/database/profile-fields";
import { profileFieldCreatedEvent } from "@/events/profile-fields";
import { auditDiff } from "@/lib/audit/diff";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import {
  namespacedProfileFieldKey,
  PROFILE_FIELD_LIMITS,
  PROFILE_NAME_KEYS,
  profileFieldCreateInputSchema,
  profileFieldKeyProblem,
} from "@/lib/profile-fields/contract";

import {
  auditableDefinition,
  errorSchema,
  json,
  knownRoleIds,
  LOCK_PROFILE_FIELDS,
  resolveFieldCategory,
  settingsFor,
} from "../lib/definition-input";

export const createProfileFieldAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.profile_fields.canManage,
  route: {
    method: "post",
    path: "/create",
    description:
      "Add a custom profile field at the end of the list (Admin only). `key` becomes `custom.<key>` and never changes. New fields default to the owner-only audience. No migration or restart is needed",
    request: {
      body: {
        required: true,
        content: {
          "application/json": { schema: profileFieldCreateInputSchema },
        },
      },
    },
    responses: {
      201: json(
        z.object({ id: z.number().int(), key: z.string() }),
        "Profile field created",
      ),
      400: json(
        errorSchema,
        "`invalid_key`, `reserved_key`, or a settings problem: `options_required`, `duplicate_option`, `invalid_range`, `max_length_too_large`",
      ),
      403: { description: "Access Denied" },
      409: json(
        errorSchema,
        "`key_taken`, `category_missing` or `limit_reached`",
      ),
    },
  },
  handler: async c => {
    const body = c.req.valid("json");
    const keyProblem = profileFieldKeyProblem(body.key);
    if (keyProblem) return c.json({ error: `${keyProblem}_key` }, 400);

    const settings = settingsFor(body.type, body.settings);
    if (!settings.ok) return c.json({ error: settings.error }, 400);

    const key = namespacedProfileFieldKey(body.key);
    const db = c.get("db");
    const roleIds = await knownRoleIds(db, body.roleIds);
    // A staff-only field is never filled in by members.
    const editableBy = body.audience === "staff" ? "staff" : body.editableBy;

    const created = await db.transaction(async tx => {
      await tx.execute(LOCK_PROFILE_FIELDS);
      const categoryId = await resolveFieldCategory(tx, body.categoryId);
      if (!categoryId) return "category_missing";
      const [{ last, total }] = await tx
        .select({ last: max(core_profile_fields.position), total: count() })
        .from(core_profile_fields);
      if (total >= PROFILE_FIELD_LIMITS.maxFields + PROFILE_NAME_KEYS.length)
        return "limit_reached";
      const [taken] = await tx
        .select({ id: core_profile_fields.id })
        .from(core_profile_fields)
        .where(eq(core_profile_fields.key, key))
        .limit(1);
      if (taken) return "key_taken";

      const values = {
        audience: body.audience,
        categoryId,
        description: body.description,
        editableBy,
        key,
        label: body.label,
        position: (last ?? -1) + 1,
        required: body.required,
        roleIds,
        settings: settings.settings,
        status: body.status,
        type: body.type,
      };
      const [row] = await tx
        .insert(core_profile_fields)
        .values(values)
        .returning({ id: core_profile_fields.id });

      await writeAuditLog(
        c,
        {
          action: "profile_field.created",
          changes: auditDiff({
            after: auditableDefinition(values),
            before: null,
          }),
          target: { id: row.id, label: key, type: "profile_field" },
        },
        tx,
      );

      return row;
    });
    if (typeof created === "string") return c.json({ error: created }, 409);

    await c.get("events").emit(profileFieldCreatedEvent, {
      fieldId: created.id,
      key,
      type: body.type,
    });

    return c.json({ id: created.id, key }, 201);
  },
});
