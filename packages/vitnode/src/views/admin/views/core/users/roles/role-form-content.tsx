import type React from "react";

import {
  IdentificationCardIcon,
  ImageIcon,
  PencilLineIcon,
  ShieldSlashIcon,
  ShieldStarIcon,
  SparkleIcon,
  UsersIcon,
} from "@phosphor-icons/react/ssr";
import { useSuspenseQueries, useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { AI_ACTION_LIMITS } from "@vitnode/api/lib/ai/action";
import { EMOJI_ICON_MAX_LENGTH } from "@vitnode/api/lib/emoji-icon";
import { multiLangValueSchema } from "@vitnode/api/lib/helpers/multi-lang";
import {
  mediaDefaults,
  mediaSettingsSchema,
  type MediaSettings,
} from "@vitnode/api/lib/media-settings";
import {
  ROLE_DEFAULT_MAX_FOLLOWING,
  ROLE_MAX_FOLLOWING,
} from "@vitnode/api/lib/member-follows/limits";
import {
  ROLE_DEFAULT_MAX_MENTIONS_PER_ITEM,
  ROLE_MAX_MENTIONS_PER_ITEM,
} from "@vitnode/api/lib/mentions/limits";
import {
  NEW_MEMBER_LINK_POLICIES,
  type NewMemberLinkPolicy,
} from "@vitnode/api/lib/moderation/spam/const";
import { SANCTION_TYPES } from "@vitnode/api/lib/moderation/warnings";
import { ROLE_EDIT_OWN_CONTENT_MAX_MINUTES } from "@vitnode/api/lib/own-content";
import {
  EDITOR_DEFAULT_UPLOAD_KINDS,
  EDITOR_UPLOAD_KINDS,
  type EditorUploadKind,
} from "@vitnode/api/lib/shared/editor-uploads";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import type {
  AutoFormOnSubmit,
  ItemAutoFormComponentProps,
} from "@/components/form/auto-form";
import type { AdminAiRoleAccessInput } from "@/views/admin/views/core/ai/ai-mutations";
import type {
  AdminAiRoleAccess,
  adminAiRoleAccessQueryOptions,
} from "@/views/admin/views/core/ai/ai-query";
import type { AdminRoleReactionsInput } from "@/views/admin/views/core/reactions/reactions-mutations";
import type { AdminRoleReactions } from "@/views/admin/views/core/reactions/reactions-query";
import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";

import { AiActionIcon } from "@/components/ai/action-icon";
import { AutoForm } from "@/components/form/auto-form";
import { AutoFormColor } from "@/components/form/fields/color";
import { AutoFormEmojiIcon } from "@/components/form/fields/emoji-icon";
import { AutoFormInput } from "@/components/form/fields/input";
import { useAdminStaffPermission } from "@/components/staff-permission/provider";
import { useDialog } from "@/components/ui/dialog";
import {
  type AiActionTranslate,
  withTranslatedAiActionText,
} from "@/lib/ai/action-text";
import { useAdminIdentity } from "@/tanstack/admin/identity";
import { RouteMessages } from "@/tanstack/i18n/route-messages";
import {
  fromAiDecimal,
  toAiDecimal,
} from "@/views/admin/views/core/ai/ai-decimal";
import { adminRoleReactionsQueryOptions } from "@/views/admin/views/core/reactions/reactions-query";
import { isAdminConfirmationCancelled } from "@/views/admin/views/core/shared/admin-mutation";
import { ADMIN_ROLE_PERMISSIONS } from "@/views/admin/views/core/shared/admin-permissions";

import {
  rolePluginSettingsForm,
  rolePluginSettingsNamespaces,
} from "./role-plugin-settings-fields";
import {
  type AdminRolePluginSettingInput,
  type AdminRolePluginSettings,
  adminRolePluginSettingsQueryOptions,
} from "./role-plugin-settings-query";
import {
  roleReactionsFields,
  roleReactionsShape,
  roleReactionsValuesOf,
} from "./role-reactions-fields";
import { RoleSanctions, RoleSanctionsDescription } from "./role-sanctions";
import {
  type RoleSettingsCategory,
  RoleSettingsLayout,
} from "./role-settings-layout";
import {
  MULTI_LANG_INLINE_CLASS_NAME,
  RoleControlField,
  RoleNumberField,
  RoleSelectField,
  RoleSwitchField,
} from "./role-settings-row";

export const ROLE_IMAGE_SIZE_MAX_KB = 1024 * 1024;
export const ROLE_DEFAULT_AVATAR_SIZE_KB = 2048;
export const ROLE_DEFAULT_COVER_SIZE_KB = 5120;

const AI_GRANTS = ["default", "allow", "deny"] as const;
type AiGrantChoice = (typeof AI_GRANTS)[number];

/** The restrictions row, which is no field of the form. */
const SANCTIONS_ROW = "sanctions";

const aiGrantId = (index: number) => `aiGrant_${index}`;
const aiLimitId = (index: number) => `aiLimit_${index}`;

const nullableInt = (min: number, max: number) =>
  z.number().int().min(min).max(max).nullable();

const aiGrantChoiceOf = (granted: boolean | undefined): AiGrantChoice =>
  granted === undefined ? "default" : granted ? "allow" : "deny";

const isAiGrantChoice = (value: unknown): value is AiGrantChoice =>
  AI_GRANTS.some(choice => choice === value);

export type AdminRoleAiValues = Omit<AdminAiRoleAccessInput, "roleId">;

/** The shape the roles API takes, as the form produces it. */
export interface AdminRoleFormValues {
  ai?: AdminRoleAiValues;
  allowBrowseAnonymously: boolean;
  allowCloseOwnContent: boolean;
  allowDeleteAccount?: boolean;
  allowDeleteOwnContent: boolean;
  allowEditOwnContent: boolean;
  allowEditPersonalInfo: boolean;
  allowHideOwnContent: boolean;
  allowMentions: boolean;
  /** Members may suggest tags; staff approve them. */
  allowSuggestTags: boolean;
  allowUploadAvatar: boolean;
  allowUploadCover: boolean;
  allowUploadFiles: boolean;
  mediaSettings?: MediaSettings;
  /** The word filter leaves this role's posts, names and headlines alone. */
  bypassWordFilter: boolean;
  color: string;
  /** What members may upload into editors. */
  editorUploadKinds: EditorUploadKind[];
  editOwnContentMinutes: null | number;
  forceBrowseAnonymously: boolean;
  maxAvatarSize: number;
  maxCoverSize: number;
  /** Members one member may follow; `null` is unlimited. */
  maxFollowing: null | number;
  maxMentionsPerItem: null | number;
  maxStorageForSubmit: null | number;
  name: { languageCode: string; value: string }[];
  /** Links from members below the trust threshold: allow, moderate or reject. */
  newMemberLinks: NewMemberLinkPolicy;
  /** The settings plugins add, saved with `PUT /admin/roles/{id}/settings`. */
  pluginSettings?: AdminRolePluginSettingInput[];
  prefix: string;
  /** The Reactions tab, saved with `PUT /admin/reactions/roles/{roleId}`. */
  reactions?: AdminRoleReactionsInput;
  /** Members must set up two-factor sign-in before they can go on. */
  requireMfa: boolean;
  totalMaxStorage: null | number;
}

/** The row an edit re-opens with. Absent for a create. */
export interface AdminRoleFormData {
  allowBrowseAnonymously: boolean;
  allowCloseOwnContent: boolean;
  allowDeleteAccount?: boolean;
  allowDeleteOwnContent: boolean;
  allowEditOwnContent: boolean;
  allowEditPersonalInfo: boolean;
  allowHideOwnContent: boolean;
  allowMentions: boolean;
  allowSuggestTags?: boolean;
  allowUploadAvatar: boolean;
  allowUploadCover: boolean;
  allowUploadFiles: boolean;
  mediaSettings?: MediaSettings;
  bypassWordFilter?: boolean;
  color: null | string;
  editorUploadKinds: string[];
  editOwnContentMinutes: null | number;
  forceBrowseAnonymously: boolean;
  guest?: boolean;
  id: number;
  maxAvatarSize: number;
  maxCoverSize: number;
  maxFollowing: null | number;
  maxMentionsPerItem: null | number;
  maxStorageForSubmit: null | number;
  name: { languageCode: string; name: string }[];
  newMemberLinks?: NewMemberLinkPolicy;
  prefix: null | string;
  requireMfa?: boolean;
  totalMaxStorage: null | number;
}

export interface AdminRoleFormProps {
  ai?: AdminAiRoleAccess;
  data?: AdminRoleFormData;
  /** Performs the write. `id` is present exactly when this is an edit. */
  onSave: (args: {
    id?: number;
    values: AdminRoleFormValues;
  }) => Promise<AdminMutationResult<unknown>>;
  /** Called once, after a save the API accepted. */
  onSaved?: () => void;
  /** The settings plugins add, one sidebar category per plugin. */
  pluginSettings?: AdminRolePluginSettings;
  /** The role's reaction settings; adds the Reactions tab. */
  reactions?: AdminRoleReactions;
}

const aiShape = (
  ai: AdminAiRoleAccess | undefined,
): Record<string, z.ZodType> => {
  if (!ai) return {};
  const grantOf = (key: string) =>
    ai.role?.grants.find(grant => grant.permission === key);

  return {
    aiUnlimited: z.boolean().default(ai.role?.unlimited ?? false),
    aiMonthlyPoints: z
      .number()
      .min(0)
      .nullable()
      .default(fromAiDecimal(ai.role?.monthlyPoints ?? null)),
    ...Object.fromEntries(
      ai.permissions.flatMap((permission, index) => [
        [
          aiGrantId(index),
          z
            .enum(AI_GRANTS)
            .default(aiGrantChoiceOf(grantOf(permission.key)?.granted)),
        ],
        [
          aiLimitId(index),
          nullableInt(
            AI_ACTION_LIMITS.dailyLimit.min,
            AI_ACTION_LIMITS.dailyLimit.max,
          ).default(grantOf(permission.key)?.dailyLimit ?? null),
        ],
      ]),
    ),
  };
};

const aiValuesOf = (
  ai: AdminAiRoleAccess,
  values: Record<string, unknown>,
): AdminRoleAiValues => {
  const points = values.aiMonthlyPoints;

  return {
    grants: ai.permissions.map((permission, index) => {
      const choice = values[aiGrantId(index)];
      const limit = values[aiLimitId(index)];
      const granted =
        !isAiGrantChoice(choice) || choice === "default"
          ? null
          : choice === "allow";

      return {
        dailyLimit: granted && typeof limit === "number" ? limit : null,
        granted,
        permission: permission.key,
      };
    }),
    monthlyPoints: typeof points === "number" ? toAiDecimal(points) : null,
    unlimited: values.aiUnlimited === true,
  };
};

const aiFields = (
  ai: AdminAiRoleAccess,
  t: ReturnType<typeof useTranslations<"admin.role">>,
  tAll: AiActionTranslate,
) => [
  {
    children: [
      {
        component: (props: ItemAutoFormComponentProps) => (
          <RoleNumberField
            {...props}
            description={t("form.ai.monthly_points_desc")}
            label={t("form.ai.monthly_points")}
            min={0}
            unitLabel={t("form.ai.points_unit")}
            unlimitedLabel={t("form.ai.site_default")}
          />
        ),
        id: "aiMonthlyPoints",
      },
    ],
    component: (props: ItemAutoFormComponentProps) => (
      <RoleSwitchField
        {...props}
        description={t("form.ai.unlimited_desc")}
        label={t("form.ai.unlimited")}
        nestedIndent={false}
        openWhen={false}
      />
    ),
    id: "aiUnlimited",
  },
  ...ai.permissions.map((permission, index) => {
    const actions = permission.actions.map(action =>
      withTranslatedAiActionText(tAll, action),
    );

    return {
      children: [
        {
          component: (props: ItemAutoFormComponentProps) => (
            <RoleNumberField
              {...props}
              label={t("form.ai.daily_limit")}
              min={0}
              unitLabel={t("form.ai.per_day")}
              unlimitedLabel={t("form.ai.action_default")}
            />
          ),
          id: aiLimitId(index),
        },
      ],
      component: (props: ItemAutoFormComponentProps) => (
        <RoleSelectField
          {...props}
          description={actions.map(action => action.description).join(" ")}
          items={[
            {
              label: permission.defaultGranted
                ? t("form.ai.grant.default_allowed")
                : t("form.ai.grant.default_denied"),
              value: "default",
            },
            { label: t("form.ai.grant.allow"), value: "allow" },
            { label: t("form.ai.grant.deny"), value: "deny" },
          ]}
          label={actions.map(action => action.title).join(" · ")}
          media={value => (
            <AiActionIcon
              enabled={
                value === "allow" ||
                (value === "default" && permission.defaultGranted)
              }
              icon={actions[0]?.icon ?? null}
            />
          )}
          openWhen="allow"
        />
      ),
      id: aiGrantId(index),
    };
  }),
];

/** A switch row with a fixed label, for the role form's many on/off settings. */
const switchField =
  (label: string, description?: string) =>
  (props: ItemAutoFormComponentProps) => (
    <RoleSwitchField {...props} description={description} label={label} />
  );

// One switch per kind in the form; the API takes the list.
const EDITOR_UPLOAD_FIELD_IDS = {
  attachment: "editorUploadAttachment",
  image: "editorUploadImage",
  video: "editorUploadVideo",
} as const satisfies Record<EditorUploadKind, string>;

const editorUploadKindsOf = (values: Record<string, unknown>) =>
  EDITOR_UPLOAD_KINDS.filter(
    kind => values[EDITOR_UPLOAD_FIELD_IDS[kind]] === true,
  );

export const AdminRoleFormContent = ({
  ai,
  data,
  onSave,
  onSaved,
  pluginSettings,
  reactions,
}: AdminRoleFormProps) => {
  const t = useTranslations("admin.role");
  const tAll = useTranslations() as unknown as AiActionTranslate;
  const plugins = rolePluginSettingsForm({
    plugins: pluginSettings ?? [],
    t: tAll,
    unlimitedLabel: t("form.plugin_settings.unlimited"),
  });
  const tCore = useTranslations("core.global.errors");
  const { setIsDirty, setOpen } = useDialog();
  // Guests never sign in.
  const hasAccounts = !data?.guest;
  const canSanction = useAdminStaffPermission(ADMIN_ROLE_PERMISSIONS.sanctions);
  const sanctionedRoleId = data && hasAccounts && canSanction ? data.id : null;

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

  const settings = data?.mediaSettings ?? mediaDefaults;
  const mediaKeys = Object.keys(mediaDefaults) as (keyof MediaSettings)[];
  const libraryFields = mediaKeys.map(key => ({
    key,
    id: "library_" + key,
    label: t(`settings.sections.library.${key}`),
  }));
  const splitList = (value: string) =>
    value
      .split(",")
      .map(token => token.trim())
      .filter(Boolean);
  const libraryShape: Record<string, z.ZodType> = Object.fromEntries(
    libraryFields.map(({ key, id }) => {
      const value = settings[key];
      return [
        id,
        Array.isArray(value)
          ? z
              .string()
              .refine(
                text =>
                  mediaSettingsSchema.shape[key].safeParse(splitList(text))
                    .success,
              )
              .default(value.join(", "))
          : typeof value === "boolean"
            ? z.boolean().default(value)
            : z
                .number()
                .int()
                .positive()
                .refine(
                  n => mediaSettingsSchema.shape[key].safeParse(n).success,
                )
                .default(value),
      ];
    }),
  );
  const formSchema = z.object({
    ...libraryShape,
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
    ...aiShape(ai),
    ...roleReactionsShape(reactions),
    ...plugins.shape,
  });

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async values => {
    const {
      [EDITOR_UPLOAD_FIELD_IDS.attachment]: _attachment,
      [EDITOR_UPLOAD_FIELD_IDS.image]: _image,
      [EDITOR_UPLOAD_FIELD_IDS.video]: _video,
      ...rest
    } = values;
    const result = await onSave({
      id: data?.id,
      values: {
        ...rest,
        mediaSettings: mediaSettingsSchema.parse(
          Object.fromEntries(
            libraryFields.map(({ key, id }) => {
              const value = (values as Record<string, unknown>)[id];
              return [
                key,
                typeof value === "string" ? splitList(value) : value,
              ];
            }),
          ),
        ),
        editorUploadKinds: editorUploadKindsOf(values),
        ai: ai ? aiValuesOf(ai, values) : undefined,
        pluginSettings: pluginSettings ? plugins.valuesOf(values) : undefined,
        reactions: reactions ? roleReactionsValuesOf(values) : undefined,
      },
    });

    if ("error" in result) {
      if (isAdminConfirmationCancelled(result.error)) return;
      toast.error(tCore("title"), {
        description: tCore("internal_server_error"),
      });

      return;
    }

    toast.success(t(data ? "edit.success" : "create.success"), {
      description: t(data ? "edit.success_desc" : "create.success_desc"),
    });
    setIsDirty?.(false);
    setOpen?.(false);
    onSaved?.();
  };

  // Keep the label and each description separate so a result can show the
  // exact text that matched, even when its control is collapsed.
  const searchText: Record<string, string[]> = {
    ...Object.fromEntries(libraryFields.map(({ id, label }) => [id, [label]])),
    name: [t("form.name")],
    color: [t("form.color")],
    prefix: [t("form.prefix"), t("form.prefix_desc")],
    allowEditOwnContent: [
      t("form.edit_own_content.allow"),
      t("form.edit_own_content.minutes"),
      t("form.edit_own_content.minutes_desc"),
    ],
    allowDeleteOwnContent: [t("form.delete_own_content.allow")],
    allowHideOwnContent: [t("form.hide_own_content.allow")],
    allowCloseOwnContent: [t("form.close_own_content.allow")],
    newMemberLinks: [
      t("form.new_member_links.label"),
      t("form.new_member_links.desc"),
    ],
    bypassWordFilter: [
      t("form.word_filter.bypass"),
      t("form.word_filter.bypass_desc"),
    ],
    allowUploadFiles: [
      t("form.upload.allow"),
      t("form.upload.allow_desc"),
      ...EDITOR_UPLOAD_KINDS.flatMap(kind => [
        t(`form.editor_uploads.${kind}`),
        t(`form.editor_uploads.${kind}_desc`),
      ]),
      t("form.upload.total_max_storage"),
      t("form.upload.total_max_storage_desc"),
      t("form.upload.max_storage_for_submit"),
      t("form.upload.max_storage_for_submit_desc"),
    ],
    allowEditPersonalInfo: [
      t("form.personal_info.allow_edit"),
      t("form.personal_info.allow_edit_desc"),
    ],
    allowUploadAvatar: [
      t("form.images.avatar.allow"),
      t("form.images.avatar.max_size"),
      t("form.images.avatar.max_size_desc"),
    ],
    allowUploadCover: [
      t("form.images.cover.allow"),
      t("form.images.cover.max_size"),
      t("form.images.cover.max_size_desc"),
    ],
    allowBrowseAnonymously: [
      t("form.browse_anonymously.allow"),
      t("form.browse_anonymously.allow_desc"),
    ],
    forceBrowseAnonymously: [
      t("form.browse_anonymously.force"),
      t("form.browse_anonymously.force_desc"),
    ],
    allowDeleteAccount: [
      t("form.delete_account.allow"),
      t("form.delete_account.allow_desc"),
    ],
    requireMfa: [
      t("form.two_factor.require"),
      t("form.two_factor.require_desc"),
    ],
    allowMentions: [
      t("form.mentions.allow"),
      t("form.mentions.allow_desc"),
      t("form.mentions.max_per_item"),
      t("form.mentions.max_per_item_desc"),
    ],
    maxFollowing: [
      t("form.member_follows.max_following"),
      t("form.member_follows.max_following_desc"),
    ],
    allowSuggestTags: [t("form.tags.suggest"), t("form.tags.suggest_desc")],
    reactAllow: [
      t("form.reactions.allow"),
      t("form.reactions.allow_own"),
      t("form.reactions.allow_own_desc"),
      t("form.reactions.per_item"),
      t("form.reactions.per_item_desc"),
      t("form.reactions.per_day"),
      t("form.reactions.per_day_desc"),
    ],
    aiUnlimited: [
      t("form.ai.unlimited"),
      t("form.ai.unlimited_desc"),
      t("form.ai.monthly_points"),
      t("form.ai.monthly_points_desc"),
    ],
    ...Object.fromEntries(
      (ai?.permissions ?? []).map((permission, index) => [
        aiGrantId(index),
        [
          ...permission.actions
            .map(action => withTranslatedAiActionText(tAll, action))
            .flatMap(action => [action.title, action.description]),
          t("form.ai.daily_limit"),
        ],
      ]),
    ),
    ...plugins.searchText,
    [SANCTIONS_ROW]: SANCTION_TYPES.flatMap(type => [
      t(`sanctions.types.${type}`),
      t(`sanctions.effects.${type}`),
    ]),
  };

  const categories: RoleSettingsCategory[] = [
    {
      icon: IdentificationCardIcon,
      id: "general",
      label: t("settings.categories.general"),
      sections: [
        {
          fields: ["name", "color", "prefix"],
          title: t("settings.sections.identity"),
        },
      ],
    },
    {
      icon: PencilLineIcon,
      id: "posting",
      label: t("settings.categories.posting"),
      sections: [
        {
          description: t("settings.sections.own_content_desc"),
          fields: [
            "allowEditOwnContent",
            "allowDeleteOwnContent",
            "allowHideOwnContent",
            "allowCloseOwnContent",
          ],
          nested: ["editOwnContentMinutes"],
          title: t("settings.sections.own_content"),
        },
        {
          fields: ["newMemberLinks"],
          title: t("settings.sections.links"),
        },
        {
          fields: ["allowSuggestTags"],
          title: t("settings.sections.tags"),
        },
        {
          fields: ["bypassWordFilter"],
          title: t("settings.sections.word_filter"),
        },
      ],
    },
    {
      icon: ImageIcon,
      id: "media",
      label: t("settings.categories.media"),
      sections: [
        {
          title: t("settings.sections.library.title"),
          description: t("settings.sections.library.desc"),
          fields: libraryFields.map(({ id }) => id),
        },
        {
          description: t("settings.sections.in_editors_desc"),
          fields: ["allowUploadFiles"],
          nested: [
            ...EDITOR_UPLOAD_KINDS.map(kind => EDITOR_UPLOAD_FIELD_IDS[kind]),
            "maxStorageForSubmit",
            "totalMaxStorage",
          ],
          title: t("settings.sections.in_editors"),
        },
      ],
    },
    {
      icon: ShieldStarIcon,
      id: "profile",
      label: t("settings.categories.profile"),
      sections: [
        {
          fields: [
            "allowEditPersonalInfo",
            "allowUploadAvatar",
            "allowUploadCover",
          ],
          nested: ["maxAvatarSize", "maxCoverSize"],
          title: t("settings.sections.profile"),
        },
        {
          fields: ["allowBrowseAnonymously", "forceBrowseAnonymously"],
          title: t("settings.sections.privacy"),
        },
        {
          fields: ["allowDeleteAccount"],
          title: t("settings.sections.account"),
        },
        ...(hasAccounts
          ? [
              {
                fields: ["requireMfa"],
                title: t("settings.sections.two_factor"),
              },
            ]
          : []),
      ],
    },
    {
      icon: UsersIcon,
      id: "community",
      label: t("settings.categories.community"),
      sections: [
        {
          fields: ["allowMentions"],
          nested: ["maxMentionsPerItem"],
          title: t("settings.sections.mentions"),
        },
        {
          fields: ["maxFollowing"],
          title: t("settings.sections.following"),
        },
        ...(reactions
          ? [
              {
                fields: ["reactAllow"],
                nested: ["reactAllowOwn", "reactPerItem", "reactPerDay"],
                title: t("settings.sections.reactions"),
              },
            ]
          : []),
      ],
    },
    ...(ai
      ? [
          {
            icon: SparkleIcon,
            id: "ai",
            label: t("settings.categories.ai"),
            sections: [
              {
                fields: ["aiUnlimited"],
                nested: ["aiMonthlyPoints"],
                title: t("settings.sections.allowance"),
              },
              {
                description: t.rich("settings.sections.actions_desc", {
                  link: chunks => (
                    <Link
                      className="text-foreground font-medium underline-offset-4 hover:underline"
                      to="/admin/core/ai/actions"
                    >
                      {chunks}
                    </Link>
                  ),
                }),
                fields: ai.permissions.map((_, index) => aiGrantId(index)),
                nested: ai.permissions.map((_, index) => aiLimitId(index)),
                title: t("settings.sections.actions"),
              },
            ],
          },
        ]
      : []),
    ...plugins.categories,
    ...(sanctionedRoleId === null
      ? []
      : [
          {
            icon: ShieldSlashIcon,
            id: "sanctions",
            label: t("sanctions.category"),
            sections: [
              {
                description: (
                  <RoleSanctionsDescription roleId={sanctionedRoleId} />
                ),
                fields: [SANCTIONS_ROW],
                title: t("sanctions.section"),
              },
            ],
          },
        ]),
  ];

  return (
    <AutoForm
      // The layout's footer sits flush under the scrolling body.
      className="gap-0"
      fields={[
        ...libraryFields.map(({ key, id, label }) => ({
          id,
          component:
            typeof settings[key] === "boolean"
              ? switchField(label)
              : (props: ItemAutoFormComponentProps) =>
                  typeof settings[key] === "number" ? (
                    <RoleNumberField
                      {...props}
                      label={label}
                      min={1}
                      unitLabel=""
                    />
                  ) : (
                    <RoleControlField
                      control={<AutoFormInput {...props} />}
                      label={label}
                    />
                  ),
        })),
        {
          component: props => (
            <RoleControlField
              control={<AutoFormInput {...props} multiLang />}
              controlClassName={MULTI_LANG_INLINE_CLASS_NAME}
              label={t("form.name")}
            />
          ),
          id: "name",
        },
        {
          component: props => (
            <RoleControlField
              control={<AutoFormColor allowRemoveColor {...props} />}
              label={t("form.color")}
            />
          ),
          id: "color",
        },
        {
          component: props => (
            <RoleControlField
              control={
                <AutoFormEmojiIcon allowRemove {...props} description="" />
              }
              description={t("form.prefix_desc")}
              label={t("form.prefix")}
            />
          ),
          id: "prefix",
        },
        {
          children: [
            ...EDITOR_UPLOAD_KINDS.map(kind => ({
              component: switchField(
                t(`form.editor_uploads.${kind}`),
                t(`form.editor_uploads.${kind}_desc`),
              ),
              id: EDITOR_UPLOAD_FIELD_IDS[kind],
            })),
            {
              component: props => (
                <RoleNumberField
                  {...props}
                  label={t("form.upload.max_storage_for_submit")}
                  min={0}
                  unitLabel={t("form.upload.in_unit")}
                  unlimitedLabel={t("form.upload.unlimited")}
                />
              ),
              id: "maxStorageForSubmit",
            },
            {
              component: props => (
                <RoleNumberField
                  {...props}
                  label={t("form.upload.total_max_storage")}
                  min={0}
                  unitLabel={t("form.upload.in_unit")}
                  unlimitedLabel={t("form.upload.unlimited")}
                />
              ),
              id: "totalMaxStorage",
            },
          ],
          component: switchField(
            t("form.upload.allow"),
            t("form.upload.allow_desc"),
          ),
          id: "allowUploadFiles",
        },
        {
          children: [
            {
              component: props => (
                <RoleNumberField
                  {...props}
                  label={t("form.edit_own_content.minutes")}
                  max={ROLE_EDIT_OWN_CONTENT_MAX_MINUTES}
                  min={1}
                  resumeValue={60}
                  unitLabel={t("form.edit_own_content.in_unit")}
                  unlimitedLabel={t("form.edit_own_content.unlimited")}
                />
              ),
              id: "editOwnContentMinutes",
            },
          ],
          component: switchField(t("form.edit_own_content.allow")),
          id: "allowEditOwnContent",
        },
        {
          component: switchField(t("form.delete_own_content.allow")),
          id: "allowDeleteOwnContent",
        },
        {
          component: switchField(t("form.hide_own_content.allow")),
          id: "allowHideOwnContent",
        },
        {
          component: switchField(t("form.close_own_content.allow")),
          id: "allowCloseOwnContent",
        },
        {
          children: [
            {
              component: props => (
                <RoleNumberField
                  {...props}
                  label={t("form.mentions.max_per_item")}
                  max={ROLE_MAX_MENTIONS_PER_ITEM}
                  min={1}
                  resumeValue={ROLE_DEFAULT_MAX_MENTIONS_PER_ITEM}
                  unitLabel={t("form.mentions.in_unit")}
                  unlimitedLabel={t("form.mentions.unlimited")}
                />
              ),
              id: "maxMentionsPerItem",
            },
          ],
          component: switchField(
            t("form.mentions.allow"),
            t("form.mentions.allow_desc"),
          ),
          id: "allowMentions",
        },
        {
          component: props => (
            <RoleSelectField
              {...props}
              description={t("form.new_member_links.desc")}
              items={NEW_MEMBER_LINK_POLICIES.map(value => ({
                label: t(`form.new_member_links.${value}`),
                value,
              }))}
              label={t("form.new_member_links.label")}
            />
          ),
          id: "newMemberLinks",
        },
        {
          component: switchField(
            t("form.tags.suggest"),
            t("form.tags.suggest_desc"),
          ),
          id: "allowSuggestTags",
        },
        {
          component: switchField(
            t("form.word_filter.bypass"),
            t("form.word_filter.bypass_desc"),
          ),
          id: "bypassWordFilter",
        },
        {
          component: switchField(
            t("form.personal_info.allow_edit"),
            t("form.personal_info.allow_edit_desc"),
          ),
          id: "allowEditPersonalInfo",
        },
        {
          component: props => (
            <RoleNumberField
              {...props}
              label={t("form.member_follows.max_following")}
              max={ROLE_MAX_FOLLOWING}
              min={1}
              resumeValue={ROLE_DEFAULT_MAX_FOLLOWING}
              unitLabel={t("form.member_follows.in_unit")}
              unlimitedLabel={t("form.member_follows.unlimited")}
            />
          ),
          id: "maxFollowing",
        },
        {
          component: switchField(
            t("form.delete_account.allow"),
            t("form.delete_account.allow_desc"),
          ),
          id: "allowDeleteAccount",
        },
        ...(hasAccounts
          ? [
              {
                component: switchField(
                  t("form.two_factor.require"),
                  t("form.two_factor.require_desc"),
                ),
                id: "requireMfa",
              } as const,
            ]
          : []),
        {
          component: switchField(
            t("form.browse_anonymously.allow"),
            t("form.browse_anonymously.allow_desc"),
          ),
          id: "allowBrowseAnonymously",
        },
        {
          component: switchField(
            t("form.browse_anonymously.force"),
            t("form.browse_anonymously.force_desc"),
          ),
          id: "forceBrowseAnonymously",
        },
        {
          children: [
            {
              component: props => (
                <RoleNumberField
                  {...props}
                  label={t("form.images.avatar.max_size")}
                  max={ROLE_IMAGE_SIZE_MAX_KB}
                  min={1}
                  unitLabel={t("form.images.in_unit")}
                />
              ),
              id: "maxAvatarSize",
            },
          ],
          component: switchField(t("form.images.avatar.allow")),
          id: "allowUploadAvatar",
        },
        {
          children: [
            {
              component: props => (
                <RoleNumberField
                  {...props}
                  label={t("form.images.cover.max_size")}
                  max={ROLE_IMAGE_SIZE_MAX_KB}
                  min={1}
                  unitLabel={t("form.images.in_unit")}
                />
              ),
              id: "maxCoverSize",
            },
          ],
          component: switchField(t("form.images.cover.allow")),
          id: "allowUploadCover",
        },
        ...(ai ? aiFields(ai, t, tAll) : []),
        ...(reactions ? roleReactionsFields(t) : []),
        ...plugins.fields,
      ]}
      formSchema={formSchema}
      layout={rendered => (
        <RoleSettingsLayout
          categories={categories}
          // Beside the form, not in it: a restriction is sent on its own.
          rendered={
            sanctionedRoleId === null
              ? rendered
              : {
                  ...rendered,
                  [SANCTIONS_ROW]: <RoleSanctions roleId={sanctionedRoleId} />,
                }
          }
          searchText={searchText}
          submitLabel={t(`${data ? "edit" : "create"}.submit`)}
        />
      )}
      onSubmit={onSubmit}
    />
  );
};

export type AdminRoleAiAccessQuery = (
  roleId: null | number,
) => ReturnType<typeof adminAiRoleAccessQueryOptions>;

/** Loads at most `MAX` namespaces per request; more plugins nest another batch. */
const PluginMessages = ({
  children,
  namespaces,
}: {
  children: React.ReactNode;
  namespaces: readonly string[];
}) => {
  const MAX = 16;
  if (namespaces.length <= MAX) {
    return (
      <RouteMessages inherit namespaces={namespaces}>
        {children}
      </RouteMessages>
    );
  }

  return (
    <RouteMessages inherit namespaces={namespaces.slice(0, MAX)}>
      <PluginMessages namespaces={namespaces.slice(MAX)}>
        {children}
      </PluginMessages>
    </RouteMessages>
  );
};

const AdminRoleFormWithReactions = (
  props: Omit<AdminRoleFormProps, "pluginSettings" | "reactions">,
) => {
  const adminUserId = useAdminIdentity();
  const roleId = props.data?.id ?? null;
  const [{ data: reactions }, { data: pluginSettings }] = useSuspenseQueries({
    queries: [
      adminRoleReactionsQueryOptions(adminUserId, roleId),
      adminRolePluginSettingsQueryOptions(adminUserId, roleId),
    ],
  });

  return (
    <PluginMessages namespaces={rolePluginSettingsNamespaces(pluginSettings)}>
      <AdminRoleFormContent
        pluginSettings={pluginSettings}
        reactions={reactions}
        {...props}
      />
    </PluginMessages>
  );
};

const AdminRoleFormWithAi = ({
  aiAccessQuery,
  ...props
}: Omit<AdminRoleFormProps, "ai" | "pluginSettings" | "reactions"> & {
  aiAccessQuery: AdminRoleAiAccessQuery;
}) => {
  const { data } = useSuspenseQuery(aiAccessQuery(props.data?.id ?? null));

  return <AdminRoleFormWithReactions ai={data} {...props} />;
};

export const AdminRoleFormDialogContent = ({
  aiAccessQuery,
  ...props
}: Omit<AdminRoleFormProps, "ai" | "pluginSettings" | "reactions"> & {
  aiAccessQuery?: AdminRoleAiAccessQuery;
}) =>
  aiAccessQuery ? (
    <AdminRoleFormWithAi aiAccessQuery={aiAccessQuery} {...props} />
  ) : (
    <AdminRoleFormWithReactions {...props} />
  );
