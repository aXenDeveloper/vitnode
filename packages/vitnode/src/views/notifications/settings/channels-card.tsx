import { InboxIcon, type LucideIcon, MailIcon, MailXIcon } from "lucide-react";
import React from "react";
import { useTranslations } from "use-intl";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { Badge } from "@/components/ui/badge";
import {
  Frame,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@/components/ui/frame";
import { ItemMedia } from "@/components/ui/item";
import { Switch } from "@/components/ui/switch";

import type { EmailChannelState } from "./email-channel";

type StatusVariant = React.ComponentProps<typeof Badge>["variant"];

const EMAIL_STATUS = {
  off: { key: "off", variant: "secondary" },
  on: { key: "on", variant: "success" },
  unavailable: { key: "unavailable", variant: "outline" },
} as const satisfies Record<
  EmailChannelState,
  { key: string; variant: StatusVariant }
>;

const ChannelRow = ({
  children,
  control,
  Icon,
  labelFor,
  title,
}: {
  children: React.ReactNode;
  control: React.ReactNode;
  Icon: LucideIcon;
  labelFor?: string;
  title: string;
}) => (
  <li className="flex items-center gap-4 px-4 py-3.5">
    <ItemMedia aria-hidden variant="tile">
      <Icon />
    </ItemMedia>
    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
      {labelFor ? (
        <label
          className="text-foreground w-fit cursor-pointer text-sm font-medium"
          htmlFor={labelFor}
        >
          {title}
        </label>
      ) : (
        <h3 className="text-foreground text-sm font-medium">{title}</h3>
      )}
      <div className="text-muted-foreground text-sm leading-relaxed text-pretty">
        {children}
      </div>
    </div>
    <div className="flex shrink-0 items-center">{control}</div>
  </li>
);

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
  const titleId = React.useId();
  const emailSwitchId = React.useId();
  const emailSwitchRef = React.useRef<HTMLButtonElement>(null);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const emailStatus = EMAIL_STATUS[emailState];

  return (
    <Frame aria-labelledby={titleId} render={<section />}>
      <FrameHeader>
        <FrameTitle id={titleId} render={<h2 />}>
          {t("channels.title")}
        </FrameTitle>
      </FrameHeader>
      <FramePanel render={<ul />}>
        <ChannelRow
          control={
            <Badge variant="success">{t("channels.status.always_on")}</Badge>
          }
          Icon={InboxIcon}
          title={t("channels.list.title")}
        >
          {t("channels.list.desc")}
        </ChannelRow>

        <ChannelRow
          control={
            emailState === "unavailable" ? (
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
            )
          }
          Icon={MailIcon}
          labelFor={emailState === "unavailable" ? undefined : emailSwitchId}
          title={t("channels.email.title")}
        >
          {emailState === "unavailable" ? (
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
          )}
        </ChannelRow>
      </FramePanel>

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
    </Frame>
  );
};
