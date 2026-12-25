import { PushPinIcon, SidebarSimpleIcon } from "@phosphor-icons/react/ssr";
import { SettingsGroup } from "@vitnode/core/views/auth/settings/settings-group";
import { useTranslations } from "use-intl";

import type { ViewerProfile } from "@/contract/settings";

import { PANEL_SIDES } from "@/contract/values";

import { SelectRow, SwitchRow } from "./preference-rows";
import { useSavePreferences } from "./use-preferences";

/** Where the global chat panel opens. */
export const PanelSettings = ({ profile }: { profile: ViewerProfile }) => {
  const t = useTranslations("@vitnode/chats.settings.panel");
  const { save } = useSavePreferences();
  const { preferences } = profile;

  return (
    <SettingsGroup description={t("desc")} title={t("title")}>
      <SelectRow
        choices={PANEL_SIDES.map(value => ({ label: t(value), value }))}
        icon={SidebarSimpleIcon}
        label={t("side")}
        onChange={panelSide => {
          save({ panelSide }, t("side"));
        }}
        value={preferences.panelSide}
      />
      <SwitchRow
        checked={preferences.panelPinned}
        description={t("pinned_desc")}
        icon={PushPinIcon}
        label={t("pinned")}
        onChange={panelPinned => {
          save({ panelPinned }, t("pinned"));
        }}
      />
    </SettingsGroup>
  );
};
