import { z } from "@hono/zod-openapi";
import { and, eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_languages_words } from "@/database/languages";
import { core_roles } from "@/database/roles";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { NEW_MEMBER_LINK_POLICIES } from "@/lib/moderation/spam/const";
import { EDITOR_UPLOAD_KINDS } from "@/lib/shared/editor-uploads";

const roleAdminSchema = z.object({
  id: z.number(),
  // Every translation of the role name - resolved to the active locale on the
  // frontend (see the `RoleFormat` component).
  name: z.array(
    z.object({
      name: z.string(),
      languageCode: z.string(),
    }),
  ),
  color: z.string().nullable(),
  prefix: z.string().nullable(),
  protected: z.boolean(),
  default: z.boolean(),
  root: z.boolean(),
  guest: z.boolean(),
  allowUploadFiles: z.boolean(),
  totalMaxStorage: z.number().nullable(),
  maxStorageForSubmit: z.number().nullable(),
  editorUploadKinds: z.array(z.enum(EDITOR_UPLOAD_KINDS)),
  allowUploadAvatar: z.boolean(),
  allowEditPersonalInfo: z.boolean(),
  allowDeleteAccount: z.boolean(),
  allowBrowseAnonymously: z.boolean(),
  forceBrowseAnonymously: z.boolean(),
  allowEditOwnContent: z.boolean(),
  editOwnContentMinutes: z.number().nullable(),
  allowDeleteOwnContent: z.boolean(),
  allowHideOwnContent: z.boolean(),
  allowCloseOwnContent: z.boolean(),
  allowMentions: z.boolean(),
  maxMentionsPerItem: z.number().nullable(),
  maxFollowing: z.number().nullable(),
  newMemberLinks: z.enum(NEW_MEMBER_LINK_POLICIES),
  bypassWordFilter: z.boolean(),
  requireMfa: z.boolean(),
  maxAvatarSize: z.number(),
  allowUploadCover: z.boolean(),
  maxCoverSize: z.number(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export const showRoleAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.roles.canView,
  route: {
    method: "get",
    description: "Get a single role by id (Admin only)",
    path: "/{id}",
    request: {
      params: z.object({
        id: z.string().openapi({ example: "1" }),
      }),
    },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: roleAdminSchema,
          },
        },
        description: "Role found",
      },
      403: {
        description: "Access Denied",
      },
      404: {
        content: {
          "application/json": {
            schema: z.object({
              error: z.string(),
            }),
          },
        },
        description: "Role not found",
      },
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const roleId = Number(id);
    if (!Number.isInteger(roleId)) {
      return c.json({ error: "Role not found" }, 404);
    }

    const [role] = await c
      .get("db")
      .select({
        id: core_roles.id,
        color: core_roles.color,
        prefix: core_roles.prefix,
        protected: core_roles.protected,
        default: core_roles.default,
        root: core_roles.root,
        guest: core_roles.guest,
        allowUploadFiles: core_roles.allowUploadFiles,
        totalMaxStorage: core_roles.totalMaxStorage,
        maxStorageForSubmit: core_roles.maxStorageForSubmit,
        editorUploadKinds: core_roles.editorUploadKinds,
        allowUploadAvatar: core_roles.allowUploadAvatar,
        allowEditPersonalInfo: core_roles.allowEditPersonalInfo,
        allowDeleteAccount: core_roles.allowDeleteAccount,
        allowBrowseAnonymously: core_roles.allowBrowseAnonymously,
        forceBrowseAnonymously: core_roles.forceBrowseAnonymously,
        allowEditOwnContent: core_roles.allowEditOwnContent,
        editOwnContentMinutes: core_roles.editOwnContentMinutes,
        allowDeleteOwnContent: core_roles.allowDeleteOwnContent,
        allowHideOwnContent: core_roles.allowHideOwnContent,
        allowCloseOwnContent: core_roles.allowCloseOwnContent,
        allowMentions: core_roles.allowMentions,
        maxMentionsPerItem: core_roles.maxMentionsPerItem,
        maxFollowing: core_roles.maxFollowing,
        newMemberLinks: core_roles.newMemberLinks,
        bypassWordFilter: core_roles.bypassWordFilter,
        requireMfa: core_roles.requireMfa,
        maxAvatarSize: core_roles.maxAvatarSize,
        allowUploadCover: core_roles.allowUploadCover,
        maxCoverSize: core_roles.maxCoverSize,
        createdAt: core_roles.createdAt,
      })
      .from(core_roles)
      .where(eq(core_roles.id, roleId))
      .limit(1);

    if (!role) {
      return c.json({ error: "Role not found" }, 404);
    }

    const names = await c
      .get("db")
      .select({
        languageCode: core_languages_words.languageCode,
        value: core_languages_words.value,
      })
      .from(core_languages_words)
      .where(
        and(
          eq(core_languages_words.tableName, "core_roles"),
          eq(core_languages_words.variable, "name"),
          eq(core_languages_words.pluginCode, "core"),
          eq(core_languages_words.itemId, roleId),
        ),
      );

    return c.json(
      {
        ...role,
        name: names.map(word => ({
          name: word.value,
          languageCode: word.languageCode,
        })),
      },
      200,
    );
  },
});
