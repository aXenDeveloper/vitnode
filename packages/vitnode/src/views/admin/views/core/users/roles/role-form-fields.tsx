import type { useTranslations } from "use-intl";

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
import { EDITOR_UPLOAD_KINDS } from "@vitnode/api/lib/shared/editor-uploads";

import type {
  ItemAutoFormComponentProps,
  ItemAutoFormProps,
} from "@/components/form/auto-form";

import { AutoFormColor } from "@/components/form/fields/color";
import { AutoFormEmojiIcon } from "@/components/form/fields/emoji-icon";
import { AutoFormInput } from "@/components/form/fields/input";
import {
  MULTI_LANG_INLINE_CLASS_NAME,
  SettingControlField,
  SettingNumberField,
  SettingSelectField,
  SettingSwitchField,
} from "@/components/settings-editor/row";

import {
  EDITOR_UPLOAD_FIELD_IDS,
  ROLE_IMAGE_SIZE_MAX_KB,
} from "./role-form-schema";

/** A switch row with a fixed label, for the role form's many on/off settings. */
const switchField =
  (label: string, description?: string) =>
  (props: ItemAutoFormComponentProps) => (
    <SettingSwitchField {...props} description={description} label={label} />
  );

/** The rows every role has; AI, reactions and plugins add theirs after these. */
export const roleFormFields = ({
  hasAccounts,
  t,
}: {
  hasAccounts: boolean;
  t: ReturnType<typeof useTranslations<"admin.role">>;
}) =>
  [
    {
      component: props => (
        <SettingControlField
          control={<AutoFormInput {...props} multiLang />}
          controlClassName={MULTI_LANG_INLINE_CLASS_NAME}
          label={t("form.name")}
        />
      ),
      id: "name",
    },
    {
      component: props => (
        <SettingControlField
          control={<AutoFormColor allowRemoveColor {...props} />}
          label={t("form.color")}
        />
      ),
      id: "color",
    },
    {
      component: props => (
        <SettingControlField
          control={<AutoFormEmojiIcon allowRemove {...props} description="" />}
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
            <SettingNumberField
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
            <SettingNumberField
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
            <SettingNumberField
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
            <SettingNumberField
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
        <SettingSelectField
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
        <SettingNumberField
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
            <SettingNumberField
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
            <SettingNumberField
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
  ] satisfies ItemAutoFormProps[];
