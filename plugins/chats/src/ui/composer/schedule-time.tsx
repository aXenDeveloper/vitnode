import { ClockIcon, WarningCircleIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldLabel,
} from "@vitnode/core/components/ui/field";
import { Input } from "@vitnode/core/components/ui/input";
import React from "react";
import { useFormatter, useTranslations } from "use-intl";

import { toLocalInput } from "../settings/local-time";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
/** The server wants at least a minute; this leaves time to press the button. */
const MIN_AHEAD_MS = 90_000;

export const browserTimeZone = (): string =>
  Intl.DateTimeFormat().resolvedOptions().timeZone;

const at = (daysAhead: number, hour: number): Date => {
  const date = new Date();
  date.setDate(date.getDate() + daysAhead);
  date.setHours(hour, 0, 0, 0);

  return date;
};

const presetsNow = () => {
  const now = new Date();
  const later = new Date(
    Math.ceil((now.getTime() + 2 * HOUR_MS) / HOUR_MS) * HOUR_MS,
  );
  const toMonday = (8 - now.getDay()) % 7 || 7;

  return [
    ...(later.getDate() === now.getDate()
      ? [{ date: later, id: "later_today" as const }]
      : []),
    { date: at(1, 9), id: "tomorrow" as const },
    ...(toMonday > 1 ? [{ date: at(toMonday, 9), id: "monday" as const }] : []),
  ];
};

/** When something is sent, in the browser's time zone, which it names. */
export const useScheduleTime = (initial?: string) => {
  const [presets] = React.useState(presetsNow);
  const [value, setValue] = React.useState(() =>
    toLocalInput(initial ? new Date(initial) : presets[0].date),
  );
  const [earliest] = React.useState(() => toLocalInput(new Date()));
  const [isTried, setIsTried] = React.useState(false);
  const date = new Date(value);

  return {
    /** The chosen time, or `null` after showing why it cannot be used. */
    check: (): null | string => {
      const isGood = date.getTime() - Date.now() >= MIN_AHEAD_MS;
      setIsTried(!isGood);

      return isGood ? date.toISOString() : null;
    },
    earliest,
    hasError: isTried,
    presets,
    setValue: (next: string) => {
      setIsTried(false);
      setValue(next);
    },
    value,
  };
};

export const ScheduleTimeField = ({
  earliest,
  hasError,
  presets,
  setValue,
  value,
}: ReturnType<typeof useScheduleTime>) => {
  const t = useTranslations("@vitnode/chats.composer.schedule");
  const format = useFormatter();
  const id = React.useId();

  return (
    <Field data-invalid={hasError}>
      <FieldLabel htmlFor={id}>{t("time")}</FieldLabel>
      <div className="flex flex-wrap gap-1.5 pointer-coarse:gap-y-3">
        {presets.map(preset => (
          <Button
            key={preset.id}
            onClick={() => {
              setValue(toLocalInput(preset.date));
            }}
            size="xs"
            variant="outline"
          >
            <ClockIcon aria-hidden weight="duotone" />
            {t(preset.id, {
              time: format.dateTime(preset.date, {
                hour: "numeric",
                minute: "numeric",
                timeZone: browserTimeZone(),
              }),
            })}
          </Button>
        ))}
      </div>
      <Input
        aria-describedby={`${id}-desc`}
        aria-invalid={hasError}
        id={id}
        min={earliest}
        onChange={event => {
          setValue(event.target.value);
        }}
        type="datetime-local"
        value={value}
      />
      {hasError ? (
        <p
          className="text-destructive flex items-center gap-1.5 text-sm"
          id={`${id}-desc`}
          role="alert"
        >
          <WarningCircleIcon
            aria-hidden
            className="size-4 shrink-0"
            weight="duotone"
          />
          {t("past")}
        </p>
      ) : (
        <FieldDescription id={`${id}-desc`}>
          {t("zone", { zone: browserTimeZone().replaceAll("_", " ") })}
        </FieldDescription>
      )}
    </Field>
  );
};

/** “Thursday, 14 March at 09:00”, for confirming what was chosen. */
export const useScheduledTimeText = () => {
  const format = useFormatter();

  return (iso: string): string =>
    format.dateTime(new Date(iso), {
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      month: "long",
      timeZone: browserTimeZone(),
      weekday: "long",
    });
};
