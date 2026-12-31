import type { SsoProfileField } from "@vitnode/api/lib/shared/sso-profile";

import { ImageIcon, UserIcon } from "@phosphor-icons/react/ssr";
import { SSO_PROFILE_FIELDS } from "@vitnode/api/lib/shared/sso-profile";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";

import type { SaveSsoPreferences } from "./sso-connections-mutations";
import type { SsoConnectionsApi } from "./sso-connections-query";

import { SettingsGroup, SettingsRow } from "../settings-group";
import { sourceOptionsFor } from "./profile-field-state";

const MANUAL = "manual";

export interface SsoProfileSnapshot {
  avatarUrl: null | string;
  firstName: null | string;
  lastName: null | string;
}

const CurrentValue = ({
  field,
  profile,
}: {
  field: SsoProfileField;
  profile: SsoProfileSnapshot;
}) => {
  const t = useTranslations("core.auth.settings.sso");

  if (field === "avatar") {
    return profile.avatarUrl ? (
      <img
        alt=""
        className="size-8 rounded-full object-cover outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
        height={32}
        src={profile.avatarUrl}
        width={32}
      />
    ) : (
      <span className="text-muted-foreground">{t("value_not_set")}</span>
    );
  }

  const value = profile[field];

  return value ? (
    <span className="text-foreground wrap-anywhere">{value}</span>
  ) : (
    <span className="text-muted-foreground">{t("value_not_set")}</span>
  );
};

export const SsoFieldsGroup = ({
  data,
  onSavePreferences,
  profile,
}: {
  data: SsoConnectionsApi;
  onSavePreferences: SaveSsoPreferences;
  profile: SsoProfileSnapshot;
}) => {
  const t = useTranslations("core.auth.settings.sso");
  const tErrors = useTranslations("core.global.errors");

  // The picked value while it saves, so the select doesn't jump back.
  const [saving, setSaving] = React.useState<
    Partial<Record<SsoProfileField, string>>
  >({});

  const onChange = async (field: SsoProfileField, picked: string) => {
    const providerId = picked === MANUAL ? null : picked;
    setSaving(current => ({ ...current, [field]: picked }));
    const result = await onSavePreferences({
      sources: { [field]: providerId },
      sync: {},
    });
    setSaving(current => ({ ...current, [field]: undefined }));

    if (!result.ok) {
      toast.error(
        result.failure === "invalid_source"
          ? t("errors.invalid_source.title")
          : tErrors("title"),
        {
          description:
            result.failure === "invalid_source"
              ? t("errors.invalid_source.desc")
              : tErrors("internal_server_error"),
        },
      );

      return;
    }

    const fieldName = t(`fields.${field}`);
    if (!providerId) {
      toast.success(t("source.saved_manual", { field: fieldName }), {
        description: t("source.saved_manual_desc"),
      });

      return;
    }

    const provider =
      data.providers.find(one => one.id === providerId)?.name ?? providerId;
    toast.success(t("source.saved_from", { field: fieldName, provider }), {
      description: t("source.saved_from_desc", { provider }),
    });
  };

  const rows = SSO_PROFILE_FIELDS.map(field => ({
    field,
    options: sourceOptionsFor(field, data.providers),
  })).filter(row => row.options.length > 0);

  if (rows.length === 0) return null;

  return (
    <SettingsGroup
      footer={t("sync.manual_edit_note")}
      title={t("groups.profile")}
    >
      {rows.map(({ field, options }) => {
        const selectId = `sso-source-${field}`;
        const current = saving[field] ?? data.sources[field];

        return (
          <SettingsRow
            description={<CurrentValue field={field} profile={profile} />}
            icon={field === "avatar" ? ImageIcon : UserIcon}
            key={field}
            label={t(`fields.${field}`)}
            labelFor={selectId}
            stacked
          >
            <NativeSelect
              className="w-full sm:w-48"
              disabled={saving[field] !== undefined}
              id={selectId}
              onChange={event => {
                void onChange(field, event.target.value);
              }}
              value={
                current && options.some(one => one.id === current)
                  ? current
                  : MANUAL
              }
            >
              <NativeSelectOption value={MANUAL}>
                {t("source.manual")}
              </NativeSelectOption>
              {options.map(provider => (
                <NativeSelectOption key={provider.id} value={provider.id}>
                  {t("source.from", { provider: provider.name })}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </SettingsRow>
        );
      })}
    </SettingsGroup>
  );
};
