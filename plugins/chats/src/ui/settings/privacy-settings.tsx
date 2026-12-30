import {
  ChatCircleIcon,
  ChecksIcon,
  FunnelIcon,
  HandWavingIcon,
  PencilLineIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react/ssr";
import { SettingsGroup } from "@vitnode/core/views/auth/settings/settings-group";
import { useTranslations } from "use-intl";

import type { ViewerProfile } from "@/contract/settings";

import { CONTACT_AUDIENCES } from "@/contract/values";

import { AudienceRoles } from "./audience-roles";
import { SelectRow, SwitchRow } from "./preference-rows";
import { useSavePreferences } from "./use-preferences";

/** Who can reach the member, and what others see of them in chats. */
export const PrivacySettings = ({ profile }: { profile: ViewerProfile }) => {
  const t = useTranslations("@vitnode/chats.settings.privacy");
  const { save } = useSavePreferences();
  const { preferences } = profile;
  const isDirectOff = !preferences.allowDirect;

  return (
    <SettingsGroup
      description={t("desc")}
      footer={
        <div className="flex flex-col gap-1">
          <p>{t("precedence")}</p>
          <p>{t("storage")}</p>
        </div>
      }
      section="chats"
      title={t("title")}
    >
      <SwitchRow
        checked={preferences.allowDirect}
        description={t(isDirectOff ? "direct.off_desc" : "direct.desc")}
        icon={ChatCircleIcon}
        label={t("direct.label")}
        onChange={allowDirect => {
          save({ allowDirect }, t("direct.label"));
        }}
      />
      <SelectRow
        choices={CONTACT_AUDIENCES.map(value => ({
          label: t(`audience.${value}`),
          value,
        }))}
        description={t("audience.desc")}
        disabled={isDirectOff}
        icon={FunnelIcon}
        label={t("audience.label")}
        onChange={audience => {
          save({ audience }, t("audience.label"));
        }}
        value={preferences.audience}
      />
      {preferences.audience === "roles" && !isDirectOff ? (
        <AudienceRoles
          onChange={audienceRoleIds => {
            save({ audienceRoleIds }, t("roles.label"));
          }}
          roleIds={preferences.audienceRoleIds}
        />
      ) : null}
      <SwitchRow
        checked={preferences.allowRequests}
        description={t("requests.desc")}
        disabled={isDirectOff || preferences.audience === "nobody"}
        icon={HandWavingIcon}
        label={t("requests.label")}
        onChange={allowRequests => {
          save({ allowRequests }, t("requests.label"));
        }}
      />
      <SwitchRow
        checked={preferences.allowInvites}
        description={t("invites.desc")}
        icon={UsersThreeIcon}
        label={t("invites.label")}
        onChange={allowInvites => {
          save({ allowInvites }, t("invites.label"));
        }}
      />
      <SwitchRow
        checked={preferences.shareTyping}
        description={t("typing.desc")}
        icon={PencilLineIcon}
        label={t("typing.label")}
        onChange={shareTyping => {
          save({ shareTyping }, t("typing.label"));
        }}
      />
      <SwitchRow
        checked={preferences.shareReceipts}
        description={t("receipts.desc")}
        icon={ChecksIcon}
        label={t("receipts.label")}
        onChange={shareReceipts => {
          save({ shareReceipts }, t("receipts.label"));
        }}
      />
    </SettingsGroup>
  );
};
