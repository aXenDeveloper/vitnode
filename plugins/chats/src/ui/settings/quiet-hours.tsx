import { MoonStarsIcon } from "@phosphor-icons/react/ssr";
import { TimePicker } from "@vitnode/core/components/ui/time-picker";
import { SettingsRow } from "@vitnode/core/views/auth/settings/settings-group";
import React from "react";
import { useTranslations } from "use-intl";

import type { ChatsPreferences } from "@/contract/settings";

import { fromClock, toClock } from "./local-time";
import { SwitchRow } from "./preference-rows";

const DEFAULT_HOURS = { from: 22 * 60, to: 7 * 60 };

/** Hours of the day without alerts, in the member's own time zone. */
export const QuietHours = ({
  onChange,
  quietHours,
  timeZone,
}: {
  onChange: (quietHours: ChatsPreferences["quietHours"]) => void;
  quietHours: ChatsPreferences["quietHours"];
  timeZone: string;
}) => {
  const t = useTranslations("@vitnode/chats.settings.notifications.quiet");
  const id = React.useId();

  return (
    <>
      <SwitchRow
        checked={quietHours !== null}
        description={t("desc")}
        icon={MoonStarsIcon}
        label={t("label")}
        onChange={isOn => {
          onChange(isOn ? DEFAULT_HOURS : null);
        }}
      />
      {quietHours ? (
        <SettingsRow
          description={t("zone", { zone: timeZone.replaceAll("_", " ") })}
          label={t("hours")}
          stacked
        >
          <div className="flex w-full items-end gap-2">
            {(["from", "to"] as const).map(edge => (
              <div className="flex min-w-0 flex-1 flex-col gap-1.5" key={edge}>
                <label
                  className="text-sm font-medium"
                  htmlFor={`${id}-${edge}`}
                >
                  {t(edge)}
                </label>
                <TimePicker
                  id={`${id}-${edge}`}
                  onChange={clock => {
                    const minutes = fromClock(clock);
                    if (minutes === null || minutes === quietHours[edge])
                      return;
                    onChange({ ...quietHours, [edge]: minutes });
                  }}
                  value={toClock(quietHours[edge])}
                />
              </div>
            ))}
          </div>
        </SettingsRow>
      ) : null}
    </>
  );
};
