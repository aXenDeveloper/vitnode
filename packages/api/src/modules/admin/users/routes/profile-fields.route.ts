import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_users } from "@/database/users";
import { userProfileFieldsUpdatedEvent } from "@/events/profile-fields";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import {
  profileFieldErrorSchema,
  profileFieldsWriteSchema,
} from "@/lib/profile-fields/contract";
import {
  profileFieldFormSchema,
  staffProfileFieldForm,
} from "@/lib/profile-fields/form";
import { profileFieldsRevision } from "@/lib/profile-fields/policy";
import {
  commitProfileFieldPlan,
  invalidateProfileFieldPages,
  profileFieldWordFilterError,
  readProfileFieldDefinitions,
  readStoredProfileFieldValues,
} from "@/lib/profile-fields/service.server";
import { planProfileFieldWrite } from "@/lib/profile-fields/write";
import { getUserRoleIds } from "@/lib/user-roles";

import { assertCanEditAdminTarget } from "../lib/assert-edit-user-permission";

const params = z.object({
  id: z.coerce.number().int().positive().openapi({ example: 1 }),
});

const notFound = {
  content: {
    "application/json": { schema: z.object({ error: z.string() }) },
  },
  description: "User not found",
};

const findMember = async (
  c: Parameters<typeof getUserRoleIds>[0],
  id: number,
) => {
  const [member] = await c
    .get("db")
    .select({ id: core_users.id, roleId: core_users.roleId })
    .from(core_users)
    .where(eq(core_users.id, id))
    .limit(1);

  return member;
};

const readForm = async (
  c: Parameters<typeof getUserRoleIds>[0],
  member: { id: number; roleId: number },
) => {
  const db = c.get("db");
  const [definitions, stored, roleIds] = await Promise.all([
    readProfileFieldDefinitions(db),
    readStoredProfileFieldValues(db, member.id),
    getUserRoleIds(c, member),
  ]);

  return {
    fields: staffProfileFieldForm({
      canEdit: true,
      definitions,
      memberRoleIds: roleIds,
      stored,
    }),
    revision: profileFieldsRevision(definitions),
  };
};

export const userProfileFieldsAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.users.canViewProfileFields,
  route: {
    method: "get",
    path: "/{id}/profile-fields",
    description:
      "A member's custom profile answers, staff-only and owner-only ones included (Admin only, `users:can_view_profile_fields`). Managing definitions alone does not grant this",
    request: { params },
    responses: {
      200: {
        content: { "application/json": { schema: profileFieldFormSchema } },
        description: "The member's custom fields",
      },
      403: { description: "Access Denied" },
      404: notFound,
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const member = await findMember(c, id);
    if (!member) return c.json({ error: "User not found" }, 404);
    c.header("Cache-Control", "private, no-store");

    return c.json(await readForm(c, member), 200);
  },
});

export const updateUserProfileFieldsAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.users.canEditProfileFields,
  route: {
    method: "patch",
    path: "/{id}/profile-fields",
    description:
      "Change a member's custom profile answers (Admin only, `users:can_edit_profile_fields`; staff accounts also need `users:can_edit_admin`). Same validation as the member's own save; staff may fill staff-only fields and never widen the audience a member agreed to. Applied atomically",
    request: {
      params,
      body: {
        required: true,
        content: { "application/json": { schema: profileFieldsWriteSchema } },
      },
    },
    responses: {
      200: {
        content: { "application/json": { schema: profileFieldFormSchema } },
        description: "The member's custom fields as they now stand",
      },
      403: { description: "Access Denied" },
      404: notFound,
      409: {
        content: {
          "application/json": {
            schema: z.object({
              error: z.literal("stale_profile_fields"),
              revision: z.string(),
            }),
          },
        },
        description: "The definitions changed since the form loaded",
      },
      422: {
        content: {
          "application/json": {
            schema: z.object({
              error: z.literal("invalid_profile_fields"),
              fields: z.array(profileFieldErrorSchema),
            }),
          },
        },
        description: "Answers refused; nothing was saved",
      },
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const write = c.req.valid("json");
    const member = await findMember(c, id);
    if (!member) return c.json({ error: "User not found" }, 404);
    await assertCanEditAdminTarget(c, member.id);

    const db = c.get("db");
    const [definitions, stored] = await Promise.all([
      readProfileFieldDefinitions(db),
      readStoredProfileFieldValues(db, member.id),
    ]);
    const revision = profileFieldsRevision(definitions);
    if (revision !== write.revision) {
      return c.json({ error: "stale_profile_fields", revision } as const, 409);
    }
    const planned = planProfileFieldWrite({
      canRead: () => true,
      canWrite: definition => definition.status !== "archived",
      definitions,
      isRequired: () => false,
      stored,
      write,
      writer: "staff",
    });
    if (!planned.ok) {
      return c.json(
        { error: "invalid_profile_fields", fields: planned.errors } as const,
        422,
      );
    }
    const filtered = await profileFieldWordFilterError(c, {
      definitions,
      plan: planned.plan,
      userId: member.id,
    });
    if (filtered) {
      return c.json(
        { error: "invalid_profile_fields", fields: [filtered] } as const,
        422,
      );
    }

    const { plan } = planned;
    if (plan.changedFieldIds.length > 0) {
      await db.transaction(async tx => {
        await commitProfileFieldPlan(tx, member.id, plan);
        await writeAuditLog(
          c,
          {
            action: "user.profile_fields_updated",
            // Which fields changed, never their old or new contents.
            metadata: { fieldIds: plan.changedFieldIds },
            target: { id: member.id, type: "user" },
          },
          tx,
        );
      });
      await invalidateProfileFieldPages(member.id);
      await c.get("events").emit(userProfileFieldsUpdatedEvent, {
        fieldIds: plan.changedFieldIds,
        source: "staff",
        userId: member.id,
      });
    }

    return c.json(await readForm(c, member), 200);
  },
});
