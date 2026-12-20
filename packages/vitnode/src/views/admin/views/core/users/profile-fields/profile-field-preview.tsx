import type {
  ProfileFieldAudience,
  ProfileFieldEditor,
  ProfileFieldType,
  ProfileFieldValue,
} from "@vitnode/api/lib/profile-fields/contract";
import type { ProfileFieldViewer } from "@vitnode/api/lib/profile-fields/policy";

import {
  EyeIcon,
  EyeSlashIcon,
  GlobeIcon,
  UserCircleIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react/ssr";
import { canViewProfileFieldAudience } from "@vitnode/api/lib/profile-fields/policy";
import { useLocale, useTranslations } from "use-intl";

import { ProfileFieldAudienceBadge } from "@/views/profile-fields/profile-field-audience-badge";
import { ProfileFieldValue as ProfileFieldValueText } from "@/views/profile-fields/profile-field-value";
import { resolveProfileFieldText } from "@/views/profile-fields/profile-fields-query";

import type { DraftProfileFieldOption } from "./profile-field-options";

import { PROFILE_FIELD_ICONS } from "./profile-field-type";

const SAMPLE_VALUES: Record<
  Exclude<ProfileFieldType, "multiselect" | "select" | "textarea">,
  ProfileFieldValue
> = {
  checkbox: true,
  date: "1994-06-12",
  integer: 12,
  text: "AeroPress",
  url: "https://example.com/portfolio",
};

const VIEWERS: {
  icon: typeof GlobeIcon;
  viewer: Exclude<ProfileFieldViewer, "staff">;
}[] = [
  { icon: GlobeIcon, viewer: "guest" },
  { icon: UsersThreeIcon, viewer: "member" },
  { icon: UserCircleIcon, viewer: "owner" },
];

const previewSampleValue = (
  type: ProfileFieldType,
  choices: { id: string }[],
  sampleTextarea: string,
): null | ProfileFieldValue => {
  switch (type) {
    case "multiselect":
      return choices.length > 0
        ? choices.slice(0, 2).map(choice => choice.id)
        : null;
    case "select":
      return choices[0]?.id ?? null;
    case "textarea":
      return sampleTextarea;
    default:
      return SAMPLE_VALUES[type];
  }
};

const PreviewViewerList = ({
  audience,
  enabled,
}: {
  audience: ProfileFieldAudience;
  enabled: boolean;
}) => {
  const t = useTranslations("admin.profile_fields.preview");

  return (
    <ul className="divide-y">
      {VIEWERS.map(({ icon: Icon, viewer }) => {
        const visible =
          enabled && canViewProfileFieldAudience(viewer, audience);
        const StateIcon = visible ? EyeIcon : EyeSlashIcon;

        return (
          <li
            className="flex items-center justify-between gap-2 py-3 text-sm"
            key={viewer}
          >
            <span className="flex items-center gap-2">
              <Icon
                aria-hidden
                className="text-muted-foreground size-4 shrink-0"
                weight="duotone"
              />
              {t(`viewers.${viewer}`)}
            </span>
            <span
              className={
                visible
                  ? "flex items-center gap-1.5 font-medium"
                  : "text-muted-foreground flex items-center gap-1.5"
              }
            >
              <StateIcon
                aria-hidden
                className="size-4 shrink-0"
                weight="duotone"
              />
              {visible ? t("sees") : t("hidden")}
            </span>
          </li>
        );
      })}
    </ul>
  );
};

const previewPolicyKey = ({
  enabled,
  memberEdits,
  required,
}: {
  enabled: boolean;
  memberEdits: boolean;
  required: boolean;
}) => {
  if (!enabled) return "disabled" as const;
  if (!memberEdits) return "staff_edits" as const;

  return required ? ("member_required" as const) : ("member_edits" as const);
};

/**
 * What the field would look like to a guest, another member and the member
 * themself, with a synthetic answer. Uses the same audience rule as the API.
 */
export const ProfileFieldPreview = ({
  audience,
  editableBy,
  enabled,
  label,
  options,
  required,
  type,
}: {
  audience: ProfileFieldAudience;
  editableBy: ProfileFieldEditor;
  enabled: boolean;
  label: { languageCode: string; value: string }[];
  options: DraftProfileFieldOption[];
  required: boolean;
  type: ProfileFieldType;
}) => {
  const t = useTranslations("admin.profile_fields.preview");
  const fields = useTranslations("admin.profile_fields");
  const TypeIcon = PROFILE_FIELD_ICONS[type];
  const locale = useLocale();
  const choices = options
    .filter(
      option =>
        !option.archived && option.label.some(item => item.value.trim()),
    )
    .map((option, index) => ({
      id: option.id ?? `preview-${index}`,
      label: option.label,
    }));
  const value = previewSampleValue(type, choices, t("sample_textarea"));
  const title = resolveProfileFieldText(label, locale) || t("untitled");
  const policyKey = previewPolicyKey({
    enabled,
    memberEdits: audience !== "staff" && editableBy === "member",
    required,
  });

  return (
    <section
      aria-labelledby="profile-field-preview-title"
      className="mt-5 flex min-w-0 flex-col gap-4 border-t pt-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3
          className="text-sm font-semibold text-balance"
          id="profile-field-preview-title"
        >
          {t("title")}
        </h3>
        {enabled ? (
          <ProfileFieldAudienceBadge audience={audience} />
        ) : (
          <span className="text-muted-foreground text-sm">
            {fields("status.disabled")}
          </span>
        )}
      </div>
      <div className="bg-card text-card-foreground ring-foreground/10 flex flex-col gap-3 rounded-xl p-4 text-sm shadow-xs ring-1">
        <span className="text-muted-foreground flex items-center gap-2">
          <TypeIcon aria-hidden className="size-4" weight="duotone" />
          {fields(`types.${type}`)}
        </span>
        <dl className="flex flex-col gap-1">
          <dt className="font-semibold wrap-anywhere">{title}</dt>
          <dd className="text-muted-foreground leading-relaxed wrap-anywhere">
            {value === null ? (
              "—"
            ) : (
              <ProfileFieldValueText field={{ choices, type, value }} />
            )}
          </dd>
        </dl>
      </div>
      <PreviewViewerList audience={audience} enabled={enabled} />
      <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
        {policyKey === "disabled" ? fields("form.enabled_tip") : t(policyKey)}
      </p>
    </section>
  );
};
