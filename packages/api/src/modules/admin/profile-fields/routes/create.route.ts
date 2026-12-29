import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { profileFieldCreatedEvent } from "@/events/profile-fields";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import {
  namespacedProfileFieldKey,
  profileFieldCreateInputSchema,
  profileFieldKeyProblem,
} from "@/lib/profile-fields/contract";
import { json, jsonBody } from "@/modules/openapi";

import {
  errorSchema,
  knownRoleIds,
  settingsFor,
} from "../lib/definition-input";
import { insertProfileField } from "../lib/insert-field";

export const createProfileFieldAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.profile_fields.canManage,
  route: {
    method: "post",
    path: "/create",
    description:
      "Add a custom profile field at the end of the list (Admin only). `key` becomes `custom.<key>` and never changes. New fields default to the owner-only audience. No migration or restart is needed",
    request: {
      body: jsonBody(profileFieldCreateInputSchema),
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

    const created = await db.transaction(
      async tx =>
        await insertProfileField(c, tx, {
          audience: body.audience,
          categoryId: body.categoryId,
          description: body.description,
          editableBy,
          key,
          label: body.label,
          required: body.required,
          roleIds,
          settings: settings.settings,
          status: body.status,
          type: body.type,
        }),
    );
    if ("error" in created) return c.json({ error: created.error }, 409);

    await c.get("events").emit(profileFieldCreatedEvent, {
      fieldId: created.id,
      key,
      type: body.type,
    });

    return c.json({ id: created.id, key }, 201);
  },
});
