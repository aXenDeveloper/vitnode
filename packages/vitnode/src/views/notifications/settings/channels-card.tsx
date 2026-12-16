import {
  BellIcon,
  MailIcon,
  MailXIcon,
  SmartphoneIcon,
  Volume2Icon,
} from "lucide-react";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  SettingsGroup,
  SettingsRow,
} from "@/views/auth/settings/settings-group";

import type { EmailChannelState } from "./email-channel";

import {
  previewNotificationSound,
  setNotificationSoundEnabled,
  useNotificationSoundEnabled,
} from "../notification-sound";

type PushPermission = "default" | "denied" | "granted" | "unsupported";

type StatusVariant = React.ComponentProps<typeof Badge>["variant"];

const PUSH_STATUS = {
  default: { key: "off", variant: "secondary" },
  denied: { key: "blocked", variant: "warning" },
  granted: { key: "on", variant: "success" },
  unsupported: { key: "unsupported", variant: "outline" },
} as const satisfies Record<
  PushPermission,
  { key: string; variant: StatusVariant }
>;

const EMAIL_STATUS = {
  off: { key: "off", variant: "secondary" },
  on: { key: "on", variant: "success" },
  unavailable: { key: "unavailable", variant: "outline" },
} as const satisfies Record<
  EmailChannelState,
  { key: string; variant: StatusVariant }
>;

const readPushPermission = (): PushPermission =>
  "Notification" in window ? Notification.permission : "unsupported";

const permissionListeners = new Set<() => void>();

const subscribeToPermission = (listener: () => void) => {
  permissionListeners.add(listener);

  return () => {
    permissionListeners.delete(listener);
  };
};

const requestPushPermission = async (): Promise<PushPermission> => {
  const next = await Notification.requestPermission();
  permissionListeners.forEach(listener => {
    listener();
  });

  return next;
};

const PushRow = () => {
  const t = useTranslations("core.auth.settings.notifications.channels");
  const permission = React.useSyncExternalStore<null | PushPermission>(
    subscribeToPermission,
    readPushPermission,
    () => null,
  );
  const [isAsking, setIsAsking] = React.useState(false);
  const status = permission ? PUSH_STATUS[permission] : null;
  const message =
    permission === "denied" || permission === "unsupported"
      ? permission
      : "desc";

  return (
    <SettingsRow
      description={
        // Browser permissions arrive after hydration. Size the row for the
        // longest localized instruction before the browser answers.
        <span className="grid">
          {(["desc", "denied", "unsupported"] as const).map(key => (
            <span
              aria-hidden={key !== message}
              className={
                key === message
                  ? "col-start-1 row-start-1"
                  : "invisible col-start-1 row-start-1"
              }
              key={key}
            >
              {t(`push.${key}`)}
            </span>
          ))}
        </span>
      }
      icon={SmartphoneIcon}
      label={t("push.title")}
    >
      <div className="flex min-w-24 justify-end">
        {permission === "default" ? (
          <Button
            aria-label={t("push.enable")}
            isLoading={isAsking}
            onClick={() => {
              setIsAsking(true);
              void requestPushPermission().then(next => {
                setIsAsking(false);
                if (next === "granted") {
                  toast.success(t("push.enabled_toast"), {
                    description: t("push.enabled_toast_desc"),
                  });
                }
              });
            }}
            size="sm"
            variant="outline"
          >
            <BellIcon aria-hidden />
            {t("push.enable_short")}
          </Button>
        ) : status ? (
          <Badge variant={status.variant}>{t(`status.${status.key}`)}</Badge>
        ) : null}
      </div>
    </SettingsRow>
  );
};

const SoundRow = () => {
  const t = useTranslations("core.auth.settings.notifications.channels.sound");
  const switchId = React.useId();
  const enabled = useNotificationSoundEnabled();

  return (
    <SettingsRow
      description={t("desc")}
      icon={Volume2Icon}
      label={t("title")}
      labelFor={switchId}
    >
      <Switch
        checked={enabled}
        id={switchId}
        onCheckedChange={on => {
          setNotificationSoundEnabled(on);
          if (on) previewNotificationSound();
          toast.success(on ? t("on_toast") : t("off_toast"), {
            description: on ? t("on_toast_desc") : t("off_toast_desc"),
          });
        }}
      />
    </SettingsRow>
  );
};

export const NotificationChannelsGroup = ({
  email,
  emailState,
  onEmailChange,
}: {
  email: string;
  emailState: EmailChannelState;
  onEmailChange: (on: boolean) => void;
}) => {
  const t = useTranslations("core.auth.settings.notifications");
  const emailSwitchId = React.useId();
  const emailSwitchRef = React.useRef<HTMLButtonElement>(null);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const emailStatus = EMAIL_STATUS[emailState];

  return (
    <>
      <SettingsGroup section="channels" title={t("channels.title")}>
        <SettingsRow
          description={t("channels.list.desc")}
          icon={BellIcon}
          label={t("channels.list.title")}
        >
          <Badge variant="success">{t("channels.status.always_on")}</Badge>
        </SettingsRow>

        <PushRow />

        <SoundRow />

        <SettingsRow
          description={
            emailState === "unavailable" ? (
              t("channels.email.unavailable")
            ) : (
              <>
                {emailState === "on"
                  ? t("channels.email.sent_to")
                  : t("channels.email.off_to")}{" "}
                <span className="text-foreground font-medium break-all">
                  {email}
                </span>
              </>
            )
          }
          icon={MailIcon}
          label={t("channels.email.title")}
          labelFor={emailState === "unavailable" ? undefined : emailSwitchId}
        >
          {emailState === "unavailable" ? (
            <Badge variant={emailStatus.variant}>
              {t(`channels.status.${emailStatus.key}`)}
            </Badge>
          ) : (
            <Switch
              checked={emailState === "on"}
              id={emailSwitchId}
              onCheckedChange={on => {
                if (on) onEmailChange(true);
                else setConfirmOpen(true);
              }}
              ref={emailSwitchRef}
            />
          )}
        </SettingsRow>
      </SettingsGroup>

      <ConfirmActionAlertDialog
        description={t("channels.email.stop_desc")}
        finalFocus={emailSwitchRef}
        icon={<MailXIcon />}
        onOpenChange={setConfirmOpen}
        onSubmit={({ onClose }) => {
          onClose();
          onEmailChange(false);
        }}
        open={confirmOpen}
        textSubmit={t("channels.email.stop_submit")}
        title={t("channels.email.stop_title")}
      />
    </>
  );
};
