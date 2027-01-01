import type { useTranslations } from "use-intl";

import {
  IdentificationCardIcon,
  ImageIcon,
  PencilLineIcon,
  ShieldSlashIcon,
  ShieldStarIcon,
  SparkleIcon,
  UsersIcon,
} from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import { SANCTION_TYPES } from "@vitnode/api/lib/moderation/warnings";
import { EDITOR_UPLOAD_KINDS } from "@vitnode/api/lib/shared/editor-uploads";

import type { SettingsEditorCategory } from "@/components/settings-editor/layout";
import type { AdminAiRoleAccess } from "@/views/admin/views/core/ai/ai-query";

import { aiGrantId, aiLimitId } from "./role-ai-fields";
import { EDITOR_UPLOAD_FIELD_IDS } from "./role-form-schema";
import { RoleSanctionsDescription } from "./role-sanctions";

/** The restrictions row, which is no field of the form. */
export const SANCTIONS_ROW = "sanctions";

/** The role editor's sidebar: every category with its sections and their fields. */
export const roleSettingsCategories = ({
  ai,
  hasAccounts,
  hasReactions,
  pluginCategories,
  sanctionedRoleId,
  t,
}: {
  ai: AdminAiRoleAccess | undefined;
  hasAccounts: boolean;
  hasReactions: boolean;
  pluginCategories: SettingsEditorCategory[];
  /** The role whose restrictions can be set, or `null` to leave them out. */
  sanctionedRoleId: null | number;
  t: ReturnType<typeof useTranslations<"admin.role">>;
}): SettingsEditorCategory[] => [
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
      ...(hasReactions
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
  ...pluginCategories,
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

/**
 * The texts the settings search goes through, by field. The label and each
 * description stay separate so a result can show the exact text that matched,
 * even when its control is collapsed.
 */
export const roleSearchText = (
  t: ReturnType<typeof useTranslations<"admin.role">>,
): Record<string, string[]> => ({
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
  requireMfa: [t("form.two_factor.require"), t("form.two_factor.require_desc")],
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
  [SANCTIONS_ROW]: SANCTION_TYPES.flatMap(type => [
    t(`sanctions.types.${type}`),
    t(`sanctions.effects.${type}`),
  ]),
});
