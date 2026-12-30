import type { NotificationEmailMode } from "@vitnode/api/lib/notifications/types";

import {
  BellIcon,
  DeviceMobileIcon,
  EnvelopeIcon,
} from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import type { NotificationPreferenceTypeView } from "@/views/notifications/notifications-query";

import {
  type NotificationChannel,
  type NotificationKind,
  NotificationPreferences,
  type NotificationPreferencesProps,
  type NotificationPreferencesValue,
} from "@/components/ui/notification-preferences";
import { NotificationTypeIcon } from "@/views/notifications/type-icon";

import { EmailModeSelect } from "./email-mode-select";

type NotificationTypeValue = NotificationPreferenceTypeView["value"];

export type NotificationTypesPatch = Record<
  string,
  Partial<NotificationTypeValue>
>;

/** What is on, of the channels the table shows for this type. */
const channelsOn = ({
  pushAvailable,
  value,
}: NotificationPreferenceTypeView) => [
  ...(value.inApp ? ["inApp"] : []),
  ...(value.push && pushAvailable ? ["push"] : []),
  ...(value.email === "none" ? [] : ["email"]),
];

/**
 * A row per notification type with a mark for each channel it can use. A type
 * with email on also offers how often to send it. `onChange` gets only what
 * changed. Types of one category stay together under its heading.
 */
export const NotificationTypesTable = ({
  className,
  disabled = false,
  headClassName,
  onChange,
  types: unordered,
}: Pick<
  NotificationPreferencesProps,
  "className" | "disabled" | "headClassName"
> & {
  onChange: (types: NotificationTypesPatch) => void;
  types: NotificationPreferenceTypeView[];
}) => {
  const t = useTranslations("core.auth.settings.notifications");
  // What to go back to when email is turned on again.
  const lastEmail = React.useRef(new Map<string, NotificationEmailMode>());
  const categories = [...new Set(unordered.map(type => type.category))];
  const types = categories.flatMap(category =>
    unordered.filter(type => type.category === category),
  );

  const detailsOf = (type: NotificationPreferenceTypeView) => {
    const modes = type.emailModes.filter(mode => mode !== "none");
    if (type.value.email === "none") return null;
    if (type.locked || disabled) {
      return type.value.email === "immediate" ? null : (
        <span className="text-muted-foreground">
          {t("types.summary.email")}: {t(`email_modes.${type.value.email}`)}
        </span>
      );
    }
    if (modes.length < 2) return null;

    return (
      <label className="text-muted-foreground flex w-fit max-w-full items-center gap-2">
        {t("types.summary.email")}
        <EmailModeSelect
          aria-label={t("types.frequency_label", { type: type.label })}
          modes={modes}
          onSelect={email => {
            onChange({ [type.id]: { email } });
          }}
          value={type.value.email}
        />
      </label>
    );
  };

  const patchOf = (
    type: NotificationPreferenceTypeView,
    next: readonly string[],
  ): Partial<NotificationTypeValue> => {
    const patch: Partial<NotificationTypeValue> = {};
    if (next.includes("inApp") !== type.value.inApp) {
      patch.inApp = !type.value.inApp;
    }
    // A stored push choice stays while the column is hidden.
    if (type.pushAvailable && next.includes("push") !== type.value.push) {
      patch.push = !type.value.push;
    }
    const emailOn = type.value.email !== "none";
    if (next.includes("email") !== emailOn) {
      if (emailOn) lastEmail.current.set(type.id, type.value.email);
      patch.email = emailOn
        ? "none"
        : (lastEmail.current.get(type.id) ??
          (type.emailModes.includes("daily") ? "daily" : "immediate"));
    }

    return patch;
  };

  const save = (next: NotificationPreferencesValue) => {
    onChange(
      Object.fromEntries(
        types.flatMap(type => {
          const patch = patchOf(type, next[type.id] ?? []);

          return Object.keys(patch).length > 0 ? [[type.id, patch]] : [];
        }),
      ),
    );
  };

  const channels: NotificationChannel[] = [
    { icon: BellIcon, id: "inApp", label: t("member_follows.in_app") },
    // Push needs a browser that has it on, see the rows at the top of the page.
    ...(types.some(type => type.pushAvailable)
      ? [
          {
            icon: DeviceMobileIcon,
            id: "push",
            label: t("types.summary.push"),
          },
        ]
      : []),
    { icon: EnvelopeIcon, id: "email", label: t("types.summary.email") },
  ];
  const kinds = types.map((type): NotificationKind => ({
    channels: [
      ...(type.inAppAvailable ? ["inApp"] : []),
      ...(type.pushAvailable ? ["push"] : []),
      ...(type.emailModes.length > 0 || type.locked ? ["email"] : []),
    ],
    description: type.description,
    details: detailsOf(type),
    group: categories.length > 1 ? type.categoryLabel : undefined,
    icon: <NotificationTypeIcon icon={type.icon} />,
    id: type.id,
    label: type.label,
    locked: type.locked
      ? t(type.mandatory ? "types.mandatory" : "types.locked")
      : undefined,
  }));

  return (
    <NotificationPreferences
      channels={channels}
      className={className}
      disabled={disabled}
      headClassName={headClassName}
      kinds={kinds}
      label={t("types.title")}
      notAvailableLabel={t("types.summary.unavailable")}
      onValueChange={save}
      value={Object.fromEntries(types.map(type => [type.id, channelsOn(type)]))}
    />
  );
};
