import type { SettingsSectionProps } from "@vitnode/core/lib/plugin";

import { useTranslations } from "use-intl";

import { AiConsentSettings } from "./ai-consent";
import { PrivacySettings } from "./privacy-settings";
import { ProfileGate } from "./profile-gate";

/** The chats part of **Settings → Privacy & data**, for `settings.privacy`. */
const ChatsPrivacySection = (_props: SettingsSectionProps) => {
  const t = useTranslations("@vitnode/chats.settings");

  return (
    <ProfileGate rows={6} title={t("privacy.title")}>
      {profile =>
        profile.limits.canUse ? (
          <>
            <PrivacySettings profile={profile} />
            <AiConsentSettings profile={profile} />
          </>
        ) : null
      }
    </ProfileGate>
  );
};

export default ChatsPrivacySection;
