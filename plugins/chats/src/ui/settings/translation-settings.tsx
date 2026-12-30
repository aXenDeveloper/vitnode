import {
  ChatCircleIcon,
  EyeSlashIcon,
  GlobeIcon,
  RowsIcon,
  TranslateIcon,
  UsersThreeIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@vitnode/core/components/ui/combobox";
import {
  SettingsGroup,
  SettingsRow,
} from "@vitnode/core/views/auth/settings/settings-group";
import { getVitNodeConfig } from "@vitnode/core/vitnode.config";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import type { ViewerProfile } from "@/contract/settings";
import type { TranslationMode } from "@/contract/values";

import { languageChoices, languageName } from "./languages";
import { SelectRow, SwitchRow } from "./preference-rows";
import { useSavePreferences } from "./use-preferences";

const MODES: TranslationMode[] = ["manual", "auto", "off"];
const SITE_LANGUAGE = "site";

const IgnoredLanguages = ({
  codes,
  onChange,
}: {
  codes: readonly string[];
  onChange: (codes: string[]) => void;
}) => {
  const t = useTranslations("@vitnode/chats.settings.translation.ignored");
  const locale = useLocale();
  const id = React.useId();
  const choices = languageChoices(
    getVitNodeConfig().i18n.locales.map(({ code }) => code),
    locale,
  ).filter(({ value }) => !codes.includes(value));

  return (
    <SettingsRow
      description={t("desc")}
      icon={EyeSlashIcon}
      label={t("label")}
      labelFor={id}
      stacked
    >
      <div className="flex w-full flex-col gap-2 @lg:max-w-64">
        {codes.length > 0 ? (
          <ul className="flex flex-wrap gap-2">
            {codes.map(code => (
              <li key={code}>
                <Button
                  aria-label={t("remove", {
                    language: languageName(code, locale),
                  })}
                  onClick={() => {
                    onChange(codes.filter(other => other !== code));
                  }}
                  size="xs"
                  variant="secondary"
                >
                  {languageName(code, locale)}
                  <XIcon aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        <Combobox
          items={choices}
          onValueChange={choice => {
            if (choice) onChange([...codes, choice.value]);
          }}
          value={null as { label: string; value: string } | null}
        >
          <ComboboxInput id={id} placeholder={t("add")} />
          <ComboboxContent>
            <ComboboxList>
              {(choice: { label: string; value: string }) => (
                <ComboboxItem key={choice.value} value={choice}>
                  {choice.label}
                </ComboboxItem>
              )}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
      </div>
    </SettingsRow>
  );
};

/** How messages in other languages are translated. Shown only to members who may translate. */
export const TranslationSettings = ({
  profile,
}: {
  profile: ViewerProfile;
}) => {
  const t = useTranslations("@vitnode/chats.settings.translation");
  const locale = useLocale();
  const { save } = useSavePreferences();
  const { preferences, settings } = profile;
  const choices = MODES.map(value => ({
    description: t(`mode_desc.${value}`),
    label: t(`mode.${value}`),
    value,
  }));
  const rows = [
    { icon: ChatCircleIcon, key: "translateDirect" as const },
    { icon: UsersThreeIcon, key: "translateGroup" as const },
    ...(settings.globalEnabled
      ? [{ icon: GlobeIcon, key: "translateGlobal" as const }]
      : []),
  ];

  return (
    <SettingsGroup
      description={t("desc")}
      footer={t("needs_ai")}
      title={t("title")}
    >
      {rows.map(({ icon, key }) => (
        <SelectRow
          choices={choices}
          icon={icon}
          key={key}
          label={t(key)}
          onChange={mode => {
            save({ [key]: mode }, t(key));
          }}
          value={preferences[key]}
        />
      ))}
      <SelectRow
        choices={[
          {
            label: t("to_site", { language: languageName(locale, locale) }),
            value: SITE_LANGUAGE,
          },
          ...languageChoices(
            getVitNodeConfig().i18n.locales.map(({ code }) => code),
            locale,
          ),
        ]}
        description={t("to_desc")}
        icon={TranslateIcon}
        label={t("to")}
        onChange={value => {
          save(
            { translateTo: value === SITE_LANGUAGE ? null : value },
            t("to"),
          );
        }}
        value={preferences.translateTo ?? SITE_LANGUAGE}
      />
      <SwitchRow
        checked={preferences.translateShowOriginal}
        description={t("show_original_desc")}
        icon={RowsIcon}
        label={t("show_original")}
        onChange={translateShowOriginal => {
          save({ translateShowOriginal }, t("show_original"));
        }}
      />
      <IgnoredLanguages
        codes={preferences.translateIgnored}
        onChange={translateIgnored => {
          save({ translateIgnored }, t("ignored.label"));
        }}
      />
    </SettingsGroup>
  );
};
