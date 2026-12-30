import { BrowserIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { SwitchRow } from "./preference-rows";

type Permission = "unsupported" | NotificationPermission;

const readPermission = (): Permission =>
  "Notification" in window ? Notification.permission : "unsupported";

const subscribe = (onChange: () => void) => {
  window.addEventListener("focus", onChange);

  return () => {
    window.removeEventListener("focus", onChange);
  };
};

/**
 * Notifications from the browser itself while every tab is in the background.
 * The browser is asked only when the member turns the switch on.
 */
export const BrowserNotificationsRow = ({
  isOn,
  onChange,
}: {
  isOn: boolean;
  onChange: (isOn: boolean) => void;
}) => {
  const t = useTranslations("@vitnode/chats.settings.notifications.browser");
  const permission = React.useSyncExternalStore<Permission>(
    subscribe,
    readPermission,
    () => "default",
  );
  const isBlocked = permission === "denied";
  const isUnsupported = permission === "unsupported";

  return (
    <SwitchRow
      checked={isOn && permission === "granted"}
      description={t(
        isUnsupported
          ? "unsupported"
          : isBlocked
            ? "blocked"
            : isOn && permission === "default"
              ? "ask_again"
              : "desc",
      )}
      disabled={isBlocked || isUnsupported}
      icon={BrowserIcon}
      label={t("label")}
      onChange={next => {
        if (!next) {
          onChange(false);

          return;
        }
        void Notification.requestPermission().then(answer => {
          // Chrome fires no focus event after the prompt.
          window.dispatchEvent(new Event("focus"));
          if (answer === "granted") onChange(true);
          else {
            toast.error(t("refused"), { description: t("refused_desc") });
          }
        });
      }}
    />
  );
};
