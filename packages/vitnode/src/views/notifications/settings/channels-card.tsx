import {
  BellIcon,
  EnvelopeIcon,
  EnvelopeSimpleIcon,
  SpeakerHighIcon,
} from "@phosphor-icons/react/ssr";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { Badge } from "@/components/ui/badge";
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

type StatusVariant = React.ComponentProps<typeof Badge>["variant"];

const EMAIL_STATUS = {
  off: { key: "off", variant: "secondary" },
  on: { key: "on", variant: "success" },
  unavailable: { key: "unavailable", variant: "outline" },
} as const satisfies Record<
  EmailChannelState,
  { key: string; variant: StatusVariant }
>;

const SoundRow = () => {
  const t = useTranslations("core.auth.settings.notifications.channels.sound");
  const switchId = React.useId();
  const enabled = useNotificationSoundEnabled();

  return (
    <SettingsRow
      description={t("desc")}
      icon={SpeakerHighIcon}
      label={t("title")}
      labelFor={switchId}
    >
      <Switch
        aria-label={t("title")}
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
  pushRows,
}: {
  email: string;
  emailState: EmailChannelState;
  onEmailChange: (on: boolean) => void;
  /** Push comes last: its rows grow once a browser has it on. */
  pushRows: React.ReactNode;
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
          icon={EnvelopeIcon}
          label={t("channels.email.title")}
          labelFor={emailState === "unavailable" ? undefined : emailSwitchId}
        >
          {emailState === "unavailable" ? (
            <Badge variant={emailStatus.variant}>
              {t(`channels.status.${emailStatus.key}`)}
            </Badge>
          ) : (
            <Switch
              aria-label={t("channels.email.title")}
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

        {pushRows}
      </SettingsGroup>

      <ConfirmActionAlertDialog
        description={t("channels.email.stop_desc")}
        finalFocus={emailSwitchRef}
        icon={<EnvelopeSimpleIcon aria-hidden weight="duotone" />}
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
