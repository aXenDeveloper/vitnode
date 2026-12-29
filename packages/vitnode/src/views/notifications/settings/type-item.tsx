import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import type { NotificationEmailMode } from "@vitnode/api/lib/notifications/types";

import {
  BellIcon,
  CaretDownIcon,
  DeviceMobileIcon,
  EnvelopeIcon,
  LockIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import type { NotificationPreferenceTypeView } from "@/views/notifications/notifications-query";

import { RevealPanel } from "@/components/reveal-panel";
import {
  NotificationPreferenceChannel,
  NotificationPreferences,
} from "@/components/ui/notification-preferences";
import { TooltipWithContent } from "@/components/ui/tooltip";
import { SETTINGS_ROW_BLEED } from "@/views/auth/settings/settings-group";
import { NotificationTypeIcon } from "@/views/notifications/type-icon";

import { EmailModeSelect } from "./email-mode-select";

export type NotificationTypePatch = Partial<
  NotificationPreferenceTypeView["value"]
>;

const ChannelChip = ({
  available,
  Icon,
  label,
  on,
}: {
  available: boolean;
  Icon: PhosphorIcon;
  label: string;
  on: boolean;
}) => {
  const t = useTranslations("core.auth.settings.notifications.types.summary");

  return (
    <span
      className={cn(
        "flex size-7 items-center justify-center rounded-md",
        !available
          ? "text-muted-foreground/30"
          : on
            ? "bg-primary/10 text-primary"
            : "text-muted-foreground/60",
      )}
    >
      <Icon aria-hidden className="size-4" weight="duotone" />
      <span className="sr-only">
        {label}: {!available ? t("unavailable") : on ? t("on") : t("off")}
      </span>
    </span>
  );
};

const EMAIL_DESCRIPTION_KEY = {
  daily: "types.email_daily",
  immediate: "types.email_immediate",
  none: "types.email_off",
  weekly: "types.email_weekly",
} as const satisfies Record<NotificationEmailMode, string>;

const NotificationTypeSummary = ({
  emailOn,
  emailShown,
  isOpen,
  onToggle,
  panelId,
  type,
}: {
  emailOn: boolean;
  emailShown: boolean;
  isOpen: boolean;
  onToggle: () => void;
  panelId: string;
  type: NotificationPreferenceTypeView;
}) => {
  const t = useTranslations("core.auth.settings.notifications");

  return (
    <div
      className={cn(
        SETTINGS_ROW_BLEED,
        "has-focus-visible:ring-ring/50 [@media(hover:hover)]:hover:bg-muted/40 relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 py-3.5 has-focus-visible:ring-3 has-focus-visible:ring-inset @md:flex",
      )}
    >
      <NotificationTypeIcon icon={type.icon} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <h4 className="flex items-center gap-1.5 text-sm font-medium text-pretty">
          {type.locked ? (
            <TooltipWithContent
              text={type.mandatory ? t("types.mandatory") : t("types.locked")}
            >
              <span
                aria-label={
                  type.mandatory ? t("types.mandatory") : t("types.locked")
                }
                className="focus-visible:ring-ring/50 relative z-10 -m-1 inline-flex cursor-help rounded-sm p-1 outline-none focus-visible:ring-3"
                role="img"
                tabIndex={0}
              >
                <LockIcon
                  aria-hidden
                  className="text-muted-foreground size-3.5 shrink-0"
                  weight="duotone"
                />
              </span>
            </TooltipWithContent>
          ) : null}
          <button
            aria-controls={panelId}
            aria-expanded={isOpen}
            className="min-w-0 text-start wrap-anywhere outline-none after:absolute after:inset-0"
            onClick={onToggle}
            type="button"
          >
            {type.label}
          </button>
        </h4>
        {type.description ? (
          <span className="text-muted-foreground text-sm leading-relaxed wrap-anywhere @md:truncate">
            {type.description}
          </span>
        ) : null}
      </div>
      <span className="col-start-2 flex shrink-0 items-center gap-0.5">
        <ChannelChip
          available={type.inAppAvailable}
          Icon={BellIcon}
          label={t("types.summary.list")}
          on={type.value.inApp}
        />
        <ChannelChip
          available={type.pushAvailable}
          Icon={DeviceMobileIcon}
          label={t("types.summary.push")}
          on={type.value.push}
        />
        <ChannelChip
          available={emailShown}
          Icon={EnvelopeIcon}
          label={t("types.summary.email")}
          on={emailOn}
        />
      </span>
      <CaretDownIcon
        aria-hidden
        className={cn(
          "text-muted-foreground col-start-3 row-start-1 size-4 shrink-0 transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
          isOpen && "rotate-180",
        )}
      />
    </div>
  );
};

const EmailFrequencySelect = ({
  frequencies,
  onSelect,
  type,
}: {
  frequencies: NotificationEmailMode[];
  onSelect: (mode: NotificationEmailMode) => void;
  type: NotificationPreferenceTypeView;
}) => {
  const t = useTranslations("core.auth.settings.notifications");
  const frequencyId = React.useId();

  return (
    <>
      <label className="sr-only" htmlFor={frequencyId}>
        {t("types.frequency_label", { type: type.label })}
      </label>
      <EmailModeSelect
        className="w-44"
        id={frequencyId}
        modes={frequencies}
        onSelect={onSelect}
        value={type.value.email}
      />
    </>
  );
};

export const NotificationTypeItem = ({
  isOpen,
  onChange,
  onToggle,
  type,
}: {
  isOpen: boolean;
  onChange: (patch: NotificationTypePatch) => void;
  onToggle: () => void;
  type: NotificationPreferenceTypeView;
}) => {
  const t = useTranslations("core.auth.settings.notifications");
  const panelId = React.useId();
  const emailOn = type.value.email !== "none";
  const emailShown = type.emailModes.length > 0 || type.locked;
  const lastFrequencyRef = React.useRef<NotificationEmailMode>(
    emailOn ? type.value.email : "daily",
  );
  const frequencies = type.emailModes.filter(mode => mode !== "none");
  const canPickFrequency = emailOn && !type.locked && frequencies.length > 1;

  return (
    <li>
      <NotificationTypeSummary
        emailOn={emailOn}
        emailShown={emailShown}
        isOpen={isOpen}
        onToggle={onToggle}
        panelId={panelId}
        type={type}
      />

      <RevealPanel
        className="-mx-4 overflow-y-clip sm:-mx-5"
        id={panelId}
        open={isOpen}
      >
        <div className="bg-muted/30 space-y-3 border-t px-4 py-4 sm:px-5">
          {type.locked ? (
            <p className="text-muted-foreground flex items-center gap-1.5 text-sm">
              <LockIcon aria-hidden className="size-3.5" weight="duotone" />
              {type.mandatory ? t("types.mandatory") : t("types.locked")}
            </p>
          ) : null}
          <NotificationPreferences label={type.label}>
            {type.inAppAvailable ? (
              <NotificationPreferenceChannel
                description={t("types.list_desc")}
                disabled={type.locked}
                icon={BellIcon}
                label={t("types.summary.list")}
                onCheckedChange={inApp => {
                  onChange({ inApp });
                }}
                checked={type.value.inApp}
              />
            ) : null}
            {type.pushAvailable ? (
              <NotificationPreferenceChannel
                description={t("types.push_desc")}
                disabled={type.locked}
                icon={DeviceMobileIcon}
                label={t("types.summary.push")}
                onCheckedChange={push => {
                  onChange({ push });
                }}
                checked={type.value.push}
              />
            ) : null}
            {emailShown ? (
              <NotificationPreferenceChannel
                description={t(EMAIL_DESCRIPTION_KEY[type.value.email])}
                disabled={type.locked}
                icon={EnvelopeIcon}
                label={t("types.summary.email")}
                onCheckedChange={on => {
                  if (!on && emailOn)
                    lastFrequencyRef.current = type.value.email;
                  onChange({ email: on ? lastFrequencyRef.current : "none" });
                }}
                checked={emailOn}
              >
                {canPickFrequency ? (
                  <EmailFrequencySelect
                    frequencies={frequencies}
                    onSelect={mode => {
                      lastFrequencyRef.current = mode;
                      onChange({ email: mode });
                    }}
                    type={type}
                  />
                ) : type.locked && emailOn ? (
                  <span className="text-muted-foreground text-sm">
                    {t(`email_modes.${type.value.email}`)}
                  </span>
                ) : null}
              </NotificationPreferenceChannel>
            ) : null}
          </NotificationPreferences>
        </div>
      </RevealPanel>
    </li>
  );
};
