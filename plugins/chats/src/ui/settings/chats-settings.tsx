import { useTranslations } from "use-intl";

import { AiConsentSettings } from "./ai-consent";
import { NotificationSettings } from "./notification-settings";
import { PanelSettings } from "./panel-settings";
import { PrivacySettings } from "./privacy-settings";
import { ProfileGate } from "./profile-gate";
import { TranslationSettings } from "./translation-settings";

/** Everything a member can choose about chats, for `/chats/settings`. */
export const ChatsSettings = () => {
  const t = useTranslations("@vitnode/chats.settings");

  return (
    <ProfileGate rows={6} title={t("notifications.title")}>
      {profile => (
        <div className="flex flex-col gap-10">
          <NotificationSettings profile={profile} />
          <PrivacySettings profile={profile} />
          {profile.limits.canTranslate ? (
            <TranslationSettings profile={profile} />
          ) : null}
          <AiConsentSettings profile={profile} />
          {profile.settings.globalEnabled && profile.limits.canReadGlobal ? (
            <PanelSettings profile={profile} />
          ) : null}
        </div>
      )}
    </ProfileGate>
  );
};
