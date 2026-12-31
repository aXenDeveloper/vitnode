import type { useTranslations } from "use-intl";

import { EMOJI_ICON_MAX_LENGTH } from "@vitnode/api/lib/emoji-icon";
import { multiLangValueSchema } from "@vitnode/api/lib/helpers/multi-lang";
import {
  ROLE_DEFAULT_MAX_FOLLOWING,
  ROLE_MAX_FOLLOWING,
} from "@vitnode/api/lib/member-follows/limits";
import {
  ROLE_DEFAULT_MAX_MENTIONS_PER_ITEM,
  ROLE_MAX_MENTIONS_PER_ITEM,
} from "@vitnode/api/lib/mentions/limits";
import { NEW_MEMBER_LINK_POLICIES } from "@vitnode/api/lib/moderation/spam/const";
import { ROLE_EDIT_OWN_CONTENT_MAX_MINUTES } from "@vitnode/api/lib/own-content";
import {
  EDITOR_DEFAULT_UPLOAD_KINDS,
  EDITOR_UPLOAD_KINDS,
  type EditorUploadKind,
} from "@vitnode/api/lib/shared/editor-uploads";
import { z } from "zod";

import type { AdminRoleFormData } from "./role-form-content";

export const ROLE_IMAGE_SIZE_MAX_KB = 1024 * 1024;
export const ROLE_DEFAULT_AVATAR_SIZE_KB = 2048;
export const ROLE_DEFAULT_COVER_SIZE_KB = 5120;

// One switch per kind in the form; the API takes the list.
export const EDITOR_UPLOAD_FIELD_IDS = {
  attachment: "editorUploadAttachment",
  image: "editorUploadImage",
  video: "editorUploadVideo",
} as const satisfies Record<EditorUploadKind, string>;

export const editorUploadKindsOf = (values: Record<string, unknown>) =>
  EDITOR_UPLOAD_KINDS.filter(
    kind => values[EDITOR_UPLOAD_FIELD_IDS[kind]] === true,
  );

export const nullableInt = (min: number, max: number) =>
  z.number().int().min(min).max(max).nullable();

/** The role form's schema; its defaults are the role's values, or a new role's. */
export const roleFormSchema = ({
  data,
  shapes,
  t,
  tCore,
}: {
  data: AdminRoleFormData | undefined;
  /** The fields of the AI, Reactions and plugin categories. */
  shapes: Record<string, z.ZodType>;
  t: ReturnType<typeof useTranslations<"admin.role">>;
  tCore: ReturnType<typeof useTranslations<"core.global.errors">>;
}) => {
  const imageSizeSchema = (fallback: number) =>
    z
      .number({ message: tCore("field_required") })
      .int()
      .min(1)
      .max(ROLE_IMAGE_SIZE_MAX_KB)
      .default(fallback);

  const editorUploadSchema = (kind: EditorUploadKind) =>
    z
      .boolean()
      .default(
        (data?.editorUploadKinds ?? EDITOR_DEFAULT_UPLOAD_KINDS).includes(kind),
      );

  return z.object({
    allowEditOwnContent: z.boolean().default(data?.allowEditOwnContent ?? true),
    allowDeleteOwnContent: z
      .boolean()
      .default(data?.allowDeleteOwnContent ?? false),
    allowHideOwnContent: z
      .boolean()
      .default(data?.allowHideOwnContent ?? false),
    allowCloseOwnContent: z
      .boolean()
      .default(data?.allowCloseOwnContent ?? false),
    editOwnContentMinutes: nullableInt(1, ROLE_EDIT_OWN_CONTENT_MAX_MINUTES)
      .default(data?.editOwnContentMinutes ?? null)
      .describe(t("form.edit_own_content.minutes_desc")),
    allowMentions: z.boolean().default(data?.allowMentions ?? true),
    maxMentionsPerItem: nullableInt(1, ROLE_MAX_MENTIONS_PER_ITEM)
      .default(
        data ? data.maxMentionsPerItem : ROLE_DEFAULT_MAX_MENTIONS_PER_ITEM,
      )
      .describe(t("form.mentions.max_per_item_desc")),
    maxFollowing: nullableInt(1, ROLE_MAX_FOLLOWING)
      .default(data ? data.maxFollowing : ROLE_DEFAULT_MAX_FOLLOWING)
      .describe(t("form.member_follows.max_following_desc")),
    newMemberLinks: z
      .enum(NEW_MEMBER_LINK_POLICIES)
      .default(data?.newMemberLinks ?? "moderate"),
    bypassWordFilter: z.boolean().default(data?.bypassWordFilter ?? false),
    allowSuggestTags: z.boolean().default(data?.allowSuggestTags ?? false),
    allowEditPersonalInfo: z
      .boolean()
      .default(data?.allowEditPersonalInfo ?? true),
    allowDeleteAccount: z.boolean().default(data?.allowDeleteAccount ?? true),
    requireMfa: z.boolean().default(data?.requireMfa ?? false),
    allowBrowseAnonymously: z
      .boolean()
      .default(data?.allowBrowseAnonymously ?? true),
    forceBrowseAnonymously: z
      .boolean()
      .default(data?.forceBrowseAnonymously ?? false),
    allowUploadAvatar: z.boolean().default(data?.allowUploadAvatar ?? true),
    allowUploadCover: z.boolean().default(data?.allowUploadCover ?? true),
    allowUploadFiles: z.boolean().default(data?.allowUploadFiles ?? true),
    [EDITOR_UPLOAD_FIELD_IDS.image]: editorUploadSchema("image"),
    [EDITOR_UPLOAD_FIELD_IDS.video]: editorUploadSchema("video"),
    [EDITOR_UPLOAD_FIELD_IDS.attachment]: editorUploadSchema("attachment"),
    maxAvatarSize: imageSizeSchema(
      data?.maxAvatarSize ?? ROLE_DEFAULT_AVATAR_SIZE_KB,
    ).describe(t("form.images.avatar.max_size_desc")),
    maxCoverSize: imageSizeSchema(
      data?.maxCoverSize ?? ROLE_DEFAULT_COVER_SIZE_KB,
    ).describe(t("form.images.cover.max_size_desc")),
    color: z
      .string()
      .max(50)
      .default(data?.color ?? ""),
    maxStorageForSubmit: z
      .number()
      .int()
      .min(0)
      .nullable()
      .default(data?.maxStorageForSubmit ?? null)
      .describe(t("form.upload.max_storage_for_submit_desc")),
    prefix: z
      .string()
      .max(EMOJI_ICON_MAX_LENGTH)
      .default(data?.prefix ?? "")
      .describe(t("form.prefix_desc")),
    name: multiLangValueSchema({ maxLength: 255, minLength: 1 })
      .min(1, { message: tCore("field_required") })
      .default(
        data?.name.map(item => ({
          languageCode: item.languageCode,
          value: item.name,
        })) ?? [],
      ),
    totalMaxStorage: z
      .number()
      .int()
      .min(0)
      .nullable()
      .default(data?.totalMaxStorage ?? null)
      .describe(t("form.upload.total_max_storage_desc")),
    ...shapes,
  });
};
