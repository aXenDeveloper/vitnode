import {
  BellIcon,
  BellSimpleSlashIcon,
  ChatTextIcon,
  GlobeIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@vitnode/core/components/ui/popover";
import {
  SettingsGroup,
  SettingsRow,
} from "@vitnode/core/views/auth/settings/settings-group";
import React from "react";
import { useFormatter, useTranslations } from "use-intl";

import type { ViewerProfile } from "@/contract/settings";

import { globalChatQueryOptions } from "@/client/queries";
import { useViewerId } from "@/client/viewer";

import { BrowserNotificationsRow } from "./browser-notifications";
import { isAhead } from "./local-time";
import { MuteMenu } from "./mute-menu";
import { SwitchRow } from "./preference-rows";
import { QuietHours } from "./quiet-hours";
import { UntilPicker } from "./until-picker";
import { useSavePreferences } from "./use-preferences";

const DoNotDisturbRow = ({
  onChange,
  until,
}: {
  onChange: (until: null | string) => void;
  until: null | string;
}) => {
  const t = useTranslations("@vitnode/chats.settings.notifications.dnd");
  const format = useFormatter();
  const [isOpen, setIsOpen] = React.useState(false);
  const activeUntil = isAhead(until) ? until : null;

  return (
    <SettingsRow
      description={
        activeUntil
          ? t("until", {
              time: format.dateTime(new Date(activeUntil), {
                dateStyle: "medium",
                timeStyle: "short",
              }),
            })
          : t("desc")
      }
      icon={BellSimpleSlashIcon}
      label={t("label")}
    >
      {activeUntil ? (
        <Button
          onClick={() => {
            onChange(null);
          }}
          size="sm"
          variant="outline"
        >
          <BellIcon aria-hidden="true" weight="duotone" />
          {t("off")}
        </Button>
      ) : (
        <Popover onOpenChange={setIsOpen} open={isOpen}>
          <PopoverTrigger render={<Button size="sm" variant="outline" />}>
            <BellSimpleSlashIcon aria-hidden="true" weight="duotone" />
            {t("on")}
          </PopoverTrigger>
          <PopoverContent align="end" className="w-80 max-w-[calc(100vw-2rem)]">
            <PopoverHeader>
              <PopoverTitle>{t("how_long")}</PopoverTitle>
            </PopoverHeader>
            <UntilPicker
              onUntil={iso => {
                setIsOpen(false);
                onChange(iso);
              }}
            />
          </PopoverContent>
        </Popover>
      )}
    </SettingsRow>
  );
};

const GlobalChatRow = () => {
  const t = useTranslations("@vitnode/chats.settings");
  const viewerId = useViewerId() ?? 0;
  const conversation = useQuery(globalChatQueryOptions(viewerId)).data
    ?.conversation;
  if (!conversation) return null;

  return (
    <SettingsRow
      description={t(`mute.saved_${conversation.viewer.notificationMode}`)}
      icon={GlobeIcon}
      label={t("notifications.global")}
    >
      <MuteMenu conversation={conversation} />
    </SettingsRow>
  );
};

/** When and how chats alert the member. Each conversation can differ through its own bell. */
export const NotificationSettings = ({
  profile,
}: {
  profile: ViewerProfile;
}) => {
  const t = useTranslations("@vitnode/chats.settings.notifications");
  const { save } = useSavePreferences();
  const { limits, preferences, settings, timeZone } = profile;

  return (
    <SettingsGroup
      description={t("desc")}
      footer={t("per_chat")}
      title={t("title")}
    >
      <DoNotDisturbRow
        onChange={dndUntil => {
          save({ dndUntil }, t("dnd.label"));
        }}
        until={preferences.dndUntil}
      />
      <QuietHours
        onChange={quietHours => {
          save({ quietHours }, t("quiet.label"));
        }}
        quietHours={preferences.quietHours}
        timeZone={timeZone}
      />
      <SwitchRow
        checked={preferences.toastPreviews}
        description={t("previews.desc")}
        icon={ChatTextIcon}
        label={t("previews.label")}
        onChange={toastPreviews => {
          save({ toastPreviews }, t("previews.label"));
        }}
      />
      <BrowserNotificationsRow
        isOn={preferences.browserNotifications}
        onChange={browserNotifications => {
          save({ browserNotifications }, t("browser.label"));
        }}
      />
      {settings.globalEnabled && limits.canReadGlobal ? (
        <GlobalChatRow />
      ) : null}
    </SettingsGroup>
  );
};
