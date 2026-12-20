import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { core_roles } from "@/database/roles";
import { roleCreatedEvent } from "@/events/roles";
import { auditDiff } from "@/lib/audit/diff";
import { multiLangAuditLabel } from "@/lib/audit/labels";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { parseEmojiIcon, serializeEmojiIcon } from "@/lib/emoji-icon";
import { NEW_MEMBER_LINK_POLICIES } from "@/lib/moderation/spam/const";
import { saveLanguageWords } from "@/lib/save-language-words";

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

export const zodCreateRoleAdminSchema = z.object({
  name: zodRoleNameSchema,
  color: z.string().max(50).optional(),
  prefix: zodRolePrefixSchema.optional(),
  allowUploadFiles: z.boolean().optional(),
  totalMaxStorage: zodRoleStorageSchema.optional(),
  maxStorageForSubmit: zodRoleStorageSchema.optional(),
  editorUploadKinds: zodRoleEditorUploadKindsSchema.optional(),
  allowUploadAvatar: z.boolean().optional(),
  allowEditPersonalInfo: z.boolean().optional(),
  allowDeleteAccount: z.boolean().optional(),
  allowBrowseAnonymously: z.boolean().optional(),
  forceBrowseAnonymously: z.boolean().optional(),
  allowEditOwnContent: z.boolean().optional(),
  editOwnContentMinutes: zodRoleEditOwnContentMinutesSchema.optional(),
  allowDeleteOwnContent: z.boolean().optional(),
  allowHideOwnContent: z.boolean().optional(),
  allowCloseOwnContent: z.boolean().optional(),
  allowMentions: z.boolean().optional(),
  maxMentionsPerItem: zodRoleMaxMentionsPerItemSchema.optional(),
  maxFollowing: zodRoleMaxFollowingSchema.optional(),
  /** Members of this role may suggest tags for staff to approve. */
  allowSuggestTags: z.boolean().optional(),
  newMemberLinks: z.enum(NEW_MEMBER_LINK_POLICIES).optional(),
  bypassWordFilter: z.boolean().optional(),
  /** Members of this role must set up two-factor sign-in before they can go on. */
  requireMfa: z.boolean().optional(),
  maxAvatarSize: zodRoleImageSizeSchema.optional(),
  allowUploadCover: z.boolean().optional(),
  maxCoverSize: zodRoleImageSizeSchema.optional(),
});

export const createRoleAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.roles.canCreate,
  route: {
    method: "post",
    description: "Create a new role (Admin only)",
    path: "/create",
    request: {
      body: {
        required: true,
        content: {
          "application/json": {
            schema: zodCreateRoleAdminSchema,
          },
        },
      },
    },
    responses: {
      201: {
        content: {
          "application/json": {
            schema: z.object({ id: z.number() }),
          },
        },
        description: "Role created",
      },
      403: {
        description: "Access Denied",
      },
    },
  },
  handler: async c => {
    const {
      name,
      color,
      prefix,
      allowUploadFiles,
      totalMaxStorage,
      maxStorageForSubmit,
      editorUploadKinds,
      allowUploadAvatar,
      allowEditPersonalInfo,
      allowDeleteAccount,
      allowBrowseAnonymously,
      forceBrowseAnonymously,
      allowEditOwnContent,
      editOwnContentMinutes,
      allowDeleteOwnContent,
      allowHideOwnContent,
      allowCloseOwnContent,
      allowMentions,
      maxMentionsPerItem,
      maxFollowing,
      allowSuggestTags,
      newMemberLinks,
      bypassWordFilter,
      requireMfa,
      maxAvatarSize,
      allowUploadCover,
      maxCoverSize,
    } = c.req.valid("json");

    const role = await c.get("db").transaction(async tx => {
      const [created] = await tx
        .insert(core_roles)
        .values({
          color: color?.trim() ? color : null,
          prefix: serializeEmojiIcon(parseEmojiIcon(prefix)) || null,
          allowUploadFiles: allowUploadFiles ?? false,
          totalMaxStorage: totalMaxStorage ?? null,
          maxStorageForSubmit: maxStorageForSubmit ?? null,
          ...(editorUploadKinds === undefined
            ? {}
            : { editorUploadKinds: [...new Set(editorUploadKinds)] }),
          ...(allowUploadAvatar === undefined ? {} : { allowUploadAvatar }),
          ...(allowEditPersonalInfo === undefined
            ? {}
            : { allowEditPersonalInfo }),
          ...(allowDeleteAccount === undefined ? {} : { allowDeleteAccount }),
          ...(allowBrowseAnonymously === undefined
            ? {}
            : { allowBrowseAnonymously }),
          forceBrowseAnonymously: forceBrowseAnonymously ?? false,
          ...(allowEditOwnContent === undefined ? {} : { allowEditOwnContent }),
          editOwnContentMinutes: editOwnContentMinutes ?? null,
          allowDeleteOwnContent: allowDeleteOwnContent ?? false,
          allowHideOwnContent: allowHideOwnContent ?? false,
          allowCloseOwnContent: allowCloseOwnContent ?? false,
          ...(allowMentions === undefined ? {} : { allowMentions }),
          ...(maxMentionsPerItem === undefined ? {} : { maxMentionsPerItem }),
          ...(maxFollowing === undefined ? {} : { maxFollowing }),
          allowSuggestTags: allowSuggestTags ?? false,
          ...(newMemberLinks === undefined ? {} : { newMemberLinks }),
          bypassWordFilter: bypassWordFilter ?? false,
          requireMfa: requireMfa ?? false,
          ...(maxAvatarSize === undefined ? {} : { maxAvatarSize }),
          ...(allowUploadCover === undefined ? {} : { allowUploadCover }),
          ...(maxCoverSize === undefined ? {} : { maxCoverSize }),
          updatedAt: new Date(),
        })
        .returning();

      await writeAuditLog(
        c,
        {
          action: "role.created",
          changes: auditDiff({
            after: { ...created, name: multiLangAuditLabel(name) },
            before: null,
            exclude: ["createdAt", "id", "updatedAt"],
          }),
          target: {
            id: created.id,
            label: multiLangAuditLabel(name),
            type: "role",
          },
        },
        tx,
      );

      return created;
    });

    await saveLanguageWords(c, {
      pluginCode: "core",
      tableName: "core_roles",
      variable: "name",
      itemId: role.id,
      values: name,
    });

    await c.get("events").emit(roleCreatedEvent, { roleId: role.id });

    return c.json({ id: role.id }, 201);
  },
});
