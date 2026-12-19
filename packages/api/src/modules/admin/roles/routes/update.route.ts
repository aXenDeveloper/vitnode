import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_roles } from "@/database/roles";
import { roleUpdatedEvent } from "@/events/roles";
import { auditDiff } from "@/lib/audit/diff";
import { multiLangAuditLabel, roleAuditLabel } from "@/lib/audit/labels";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { parseEmojiIcon, serializeEmojiIcon } from "@/lib/emoji-icon";
import { NEW_MEMBER_LINK_POLICIES } from "@/lib/moderation/spam/const";
import { saveLanguageWords } from "@/lib/save-language-words";
import { invalidateAllStaffPermissions } from "@/lib/staff-permission-cache";
import { assertIdentityConfirmed } from "@/models/identity-confirmation";

import { assertCanManageAdminRole } from "../lib/assert-manage-admin-role";
import {
  zodRoleEditorUploadKindsSchema,
  zodRoleEditOwnContentMinutesSchema,
  zodRoleImageSizeSchema,
  zodRoleMaxFollowingSchema,
  zodRoleMaxMentionsPerItemSchema,
  zodRoleNameSchema,
  zodRolePrefixSchema,
  zodRoleStorageSchema,
} from "../roles.schema";

export const zodUpdateRoleAdminSchema = z
  .object({
    name: zodRoleNameSchema,
    color: z.string().max(50),
    prefix: zodRolePrefixSchema,
    allowUploadFiles: z.boolean(),
    totalMaxStorage: zodRoleStorageSchema,
    maxStorageForSubmit: zodRoleStorageSchema,
    editorUploadKinds: zodRoleEditorUploadKindsSchema,
    allowUploadAvatar: z.boolean(),
    allowEditPersonalInfo: z.boolean(),
    allowDeleteAccount: z.boolean(),
    allowBrowseAnonymously: z.boolean(),
    forceBrowseAnonymously: z.boolean(),
    allowEditOwnContent: z.boolean(),
    editOwnContentMinutes: zodRoleEditOwnContentMinutesSchema,
    allowDeleteOwnContent: z.boolean(),
    allowHideOwnContent: z.boolean(),
    allowCloseOwnContent: z.boolean(),
    allowScheduleOwnContent: z.boolean(),
    allowMentions: z.boolean(),
    maxMentionsPerItem: zodRoleMaxMentionsPerItemSchema,
    maxFollowing: zodRoleMaxFollowingSchema,
    newMemberLinks: z.enum(NEW_MEMBER_LINK_POLICIES),
    bypassWordFilter: z.boolean(),
    requireMfa: z.boolean(),
    maxAvatarSize: zodRoleImageSizeSchema,
    allowUploadCover: z.boolean(),
    maxCoverSize: zodRoleImageSizeSchema,
  })
  .partial()
  .refine(body => Object.values(body).some(value => value !== undefined), {
    message: "At least one field is required",
  });

export const updateRoleAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.roles.canEdit,
  route: {
    method: "patch",
    description: "Update a role by id (Admin only)",
    path: "/{id}",
    request: {
      params: z.object({
        id: z.string().openapi({ example: "1" }),
      }),
      body: {
        required: true,
        content: {
          "application/json": {
            schema: zodUpdateRoleAdminSchema,
          },
        },
      },
    },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({ id: z.number() }),
          },
        },
        description: "Role updated",
      },
      403: {
        description: "Access Denied",
      },
      404: {
        content: {
          "application/json": {
            schema: z.object({ error: z.string() }),
          },
        },
        description: "Role not found",
      },
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const db = c.get("db");

    const roleId = Number(id);
    if (!Number.isInteger(roleId)) {
      return c.json({ error: "Role not found" }, 404);
    }

    const [role] = await db
      .select()
      .from(core_roles)
      .where(eq(core_roles.id, roleId))
      .limit(1);

    if (!role) {
      return c.json({ error: "Role not found" }, 404);
    }

    // Editing a role that grants admin access requires the elevated permission.
    await assertCanManageAdminRole(c, { roleId, permission: "can_edit_admin" });

    const values: Partial<typeof core_roles.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (body.color !== undefined) {
      values.color = body.color.trim() ? body.color : null;
    }
    if (body.prefix !== undefined) {
      values.prefix = serializeEmojiIcon(parseEmojiIcon(body.prefix)) || null;
    }
    if (body.allowUploadFiles !== undefined) {
      values.allowUploadFiles = body.allowUploadFiles;
    }
    // `null` is a meaningful value here (unlimited), so only skip `undefined`.
    if (body.totalMaxStorage !== undefined) {
      values.totalMaxStorage = body.totalMaxStorage;
    }
    if (body.maxStorageForSubmit !== undefined) {
      values.maxStorageForSubmit = body.maxStorageForSubmit;
    }
    if (body.allowEditPersonalInfo !== undefined) {
      values.allowEditPersonalInfo = body.allowEditPersonalInfo;
    }
    if (body.allowDeleteAccount !== undefined) {
      values.allowDeleteAccount = body.allowDeleteAccount;
    }
    if (body.allowBrowseAnonymously !== undefined) {
      values.allowBrowseAnonymously = body.allowBrowseAnonymously;
    }
    if (body.forceBrowseAnonymously !== undefined) {
      values.forceBrowseAnonymously = body.forceBrowseAnonymously;
    }
    if (body.allowEditOwnContent !== undefined) {
      values.allowEditOwnContent = body.allowEditOwnContent;
    }
    if (body.editOwnContentMinutes !== undefined) {
      values.editOwnContentMinutes = body.editOwnContentMinutes;
    }
    if (body.allowDeleteOwnContent !== undefined) {
      values.allowDeleteOwnContent = body.allowDeleteOwnContent;
    }
    if (body.allowHideOwnContent !== undefined) {
      values.allowHideOwnContent = body.allowHideOwnContent;
    }
    if (body.allowCloseOwnContent !== undefined) {
      values.allowCloseOwnContent = body.allowCloseOwnContent;
    }
    if (body.allowScheduleOwnContent !== undefined) {
      values.allowScheduleOwnContent = body.allowScheduleOwnContent;
    }
    if (body.editorUploadKinds !== undefined) {
      values.editorUploadKinds = [...new Set(body.editorUploadKinds)];
    }
    if (body.allowMentions !== undefined) {
      values.allowMentions = body.allowMentions;
    }
    if (body.maxMentionsPerItem !== undefined) {
      values.maxMentionsPerItem = body.maxMentionsPerItem;
    }
    if (body.maxFollowing !== undefined) {
      values.maxFollowing = body.maxFollowing;
    }
    if (body.newMemberLinks !== undefined) {
      values.newMemberLinks = body.newMemberLinks;
    }
    if (body.bypassWordFilter !== undefined) {
      values.bypassWordFilter = body.bypassWordFilter;
    }
    if (body.requireMfa !== undefined && body.requireMfa !== role.requireMfa) {
      await assertIdentityConfirmed(c);
      values.requireMfa = body.requireMfa;
    }

    if (body.allowUploadAvatar !== undefined) {
      values.allowUploadAvatar = body.allowUploadAvatar;
    }
    if (body.maxAvatarSize !== undefined) {
      values.maxAvatarSize = body.maxAvatarSize;
    }
    if (body.allowUploadCover !== undefined) {
      values.allowUploadCover = body.allowUploadCover;
    }
    if (body.maxCoverSize !== undefined) {
      values.maxCoverSize = body.maxCoverSize;
    }

    const label = await roleAuditLabel(c, roleId);
    const renamed =
      body.name === undefined ? label : multiLangAuditLabel(body.name);

    await db.transaction(async tx => {
      await tx.update(core_roles).set(values).where(eq(core_roles.id, roleId));

      const changes = auditDiff({
        after: { ...role, ...values, name: renamed },
        before: { ...role, name: label },
        exclude: ["createdAt", "id", "updatedAt"],
      });
      if (changes) {
        await writeAuditLog(
          c,
          {
            action: "role.updated",
            changes,
            target: { id: roleId, label: renamed, type: "role" },
          },
          tx,
        );
      }
    });

    if (body.name !== undefined) {
      await saveLanguageWords(c, {
        pluginCode: "core",
        tableName: "core_roles",
        variable: "name",
        itemId: roleId,
        values: body.name,
      });
    }

    // `root` is part of every permission resolution, so an edit here can change
    // the answer for every member of this role at once.
    await invalidateAllStaffPermissions(c);

    await c.get("events").emit(roleUpdatedEvent, { roleId });

    return c.json({ id: roleId }, 200);
  },
});
