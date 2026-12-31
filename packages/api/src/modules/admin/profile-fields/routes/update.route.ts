import { z } from "@hono/zod-openapi";
import { and, eq, max, ne, sql } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_profile_fields } from "@/database/profile-fields";
import { profileFieldUpdatedEvent } from "@/events/profile-fields";
import { auditDiff } from "@/lib/audit/diff";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import {
  PROFILE_NAME_KEYS,
  profileFieldUpdateInputSchema,
} from "@/lib/profile-fields/contract";
import { canChangeProfileFieldType } from "@/lib/profile-fields/definitions";
import { widensProfileFieldAudience } from "@/lib/profile-fields/policy";
import {
  invalidateProfileFieldPages,
  type ProfileFieldsDb,
  readProfileFieldDefinition,
} from "@/lib/profile-fields/service.server";
import { json, jsonBody } from "@/modules/openapi";

import {
  answerCounts,
  answersHoldingOptions,
  answersNarrowerThan,
  auditableDefinition,
  errorSchema,
  idParams,
  knownRoleIds,
  LOCK_PROFILE_FIELDS,
  resolveFieldCategory,
  settingsFor,
} from "../lib/definition-input";

const nextPosition = async (tx: ProfileFieldsDb, categoryId: number) => {
  const [{ last }] = await tx
    .select({ last: max(core_profile_fields.position) })
    .from(core_profile_fields)
    .where(eq(core_profile_fields.categoryId, categoryId));
  return (last ?? -1) + 1;
};

export const updateProfileFieldAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.profile_fields.canManage,
  route: {
    method: "patch",
    path: "/{id}",
    description:
      "Edit a custom profile field (Admin only). Answers are kept. A used field cannot change type (except short to multiline text), a used choice must be archived instead of removed, and widening the audience needs `confirmWiden`: answers saved under the narrower audience stay that private until each member confirms, and ones saved as staff-only are never shown to the member",
    request: {
      params: idParams,
      body: jsonBody(profileFieldUpdateInputSchema),
    },
    responses: {
      200: json(
        z.object({ id: z.number().int(), version: z.number().int() }),
        "Profile field updated",
      ),
      400: json(errorSchema, "A settings problem"),
      403: { description: "Access Denied" },
      404: json(errorSchema, "Profile field not found"),
      409: json(
        errorSchema.extend({
          /** With `confirm_widen`: answers that will stay private for now. */
          pending: z.number().int().optional(),
          /** With `option_in_use` and `type_in_use`: answers affected. */
          answers: z.number().int().optional(),
        }),
        "`archived`, `type_in_use`, `option_in_use` or `confirm_widen`",
      ),
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const db = c.get("db");
    const current = await readProfileFieldDefinition(db, id);
    if (!current) return c.json({ error: "not_found" }, 404);
    if (current.status === "archived") {
      return c.json({ error: "archived" }, 409);
    }

    const type = body.type ?? current.type;
    if (type !== current.type) {
      const answers = (await answerCounts(db, [id])).get(id) ?? 0;
      if (
        !canChangeProfileFieldType({
          from: current.type,
          hasAnswers: answers > 0,
          to: type,
        })
      ) {
        return c.json({ answers, error: "type_in_use" }, 409);
      }
    }

    const settings = settingsFor(type, body.settings, current.settings);
    if (!settings.ok) return c.json({ error: settings.error }, 400);
    const holding = await answersHoldingOptions(
      db,
      id,
      settings.removedOptionIds,
    );
    if (holding > 0) {
      return c.json({ answers: holding, error: "option_in_use" }, 409);
    }

    const widened = widensProfileFieldAudience(current.audience, body.audience);
    if (widened && !body.confirmWiden) {
      return c.json(
        {
          error: "confirm_widen",
          pending: await answersNarrowerThan(db, id, body.audience),
        },
        409,
      );
    }

    const next = {
      audience: body.audience,
      categoryId: body.categoryId ?? current.categoryId,
      description: body.description,
      editableBy: body.audience === "staff" ? "staff" : body.editableBy,
      label: body.label,
      required: body.required,
      roleIds: await knownRoleIds(db, body.roleIds),
      settings: settings.settings,
      status: body.status,
      type,
    } as const;

    const updateResult = await db.transaction(async tx => {
      await tx.execute(LOCK_PROFILE_FIELDS);
      if (!(await resolveFieldCategory(tx, next.categoryId))) {
        return { error: "category_missing" as const };
      }
      // Positions belong to siblings. A move appends to the new category.
      const position =
        next.categoryId !== current.categoryId
          ? await nextPosition(tx, next.categoryId)
          : undefined;
      const [row] = await tx
        .update(core_profile_fields)
        .set({
          ...next,
          position,
          version: sql`${core_profile_fields.version} + 1`,
        })
        .where(
          and(
            eq(core_profile_fields.id, id),
            ne(core_profile_fields.status, "archived"),
          ),
        )
        .returning({ version: core_profile_fields.version });
      // Only archived fields can be deleted, so a missing row was archived too.
      if (!row) return { error: "archived" as const };
      await writeAuditLog(
        c,
        {
          action: "profile_field.updated",
          changes: auditDiff({
            after: auditableDefinition(next),
            before: auditableDefinition(current),
          }),
          metadata: {
            descriptionChanged:
              JSON.stringify(current.description) !==
              JSON.stringify(next.description),
            optionsChanged:
              JSON.stringify(current.settings) !==
              JSON.stringify(next.settings),
          },
          target: { id, label: current.key, type: "profile_field" },
        },
        tx,
      );

      return { version: row.version };
    });

    if ("error" in updateResult) {
      return c.json({ error: updateResult.error }, 409);
    }
    const { version } = updateResult;
    await invalidateProfileFieldPages();
    await c.get("events").emit(profileFieldUpdatedEvent, {
      fieldId: id,
      key: current.key,
      widened,
    });

    return c.json({ id, version }, 200);
  },
});

/** The sole editable property of an account name is its placement. */
export const moveProfileNameRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.profile_fields.canManage,
  route: {
    method: "patch",
    path: "/built-in/{key}",
    description:
      "Move an account name to the end of another profile field category.",
    request: {
      params: z.object({ key: z.enum(PROFILE_NAME_KEYS) }),
      body: jsonBody(z.object({ categoryId: z.number().int().positive() })),
    },
    responses: {
      200: { description: "Name placement saved" },
      403: { description: "Access denied" },
      404: json(errorSchema, "Name or category not found"),
    },
  },
  handler: async c => {
    const { key } = c.req.valid("param");
    const { categoryId } = c.req.valid("json");
    const result = await c.get("db").transaction(async tx => {
      await tx.execute(LOCK_PROFILE_FIELDS);
      const [current] = await tx
        .select({
          id: core_profile_fields.id,
          categoryId: core_profile_fields.categoryId,
        })
        .from(core_profile_fields)
        .where(eq(core_profile_fields.key, key));
      if (!current || !(await resolveFieldCategory(tx, categoryId)))
        return null;
      if (current.categoryId === categoryId) return "unchanged";
      await tx
        .update(core_profile_fields)
        .set({ categoryId, position: await nextPosition(tx, categoryId) })
        .where(eq(core_profile_fields.id, current.id));
      await writeAuditLog(
        c,
        {
          action: "profile_field.updated",
          changes: auditDiff({
            before: { categoryId: current.categoryId },
            after: { categoryId },
          }),
          target: { type: "profile_field", id: current.id, label: key },
        },
        tx,
      );
      return current.id;
    });
    if (result === null) return c.json({ error: "not_found" }, 404);
    if (result !== "unchanged") {
      await c.get("events").emit(profileFieldUpdatedEvent, {
        fieldId: result,
        key,
        widened: false,
      });
    }
    return c.body(null, 200);
  },
});
