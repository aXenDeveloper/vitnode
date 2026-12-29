import { cn } from "cn";
import { useId, useState } from "react";
import { useFormatter, useTranslations } from "use-intl";

import { CopyButton } from "./copy-button";
import { NativeSelect, NativeSelectOption } from "./native-select";

const frequencies = [
  "interval",
  "hourly",
  "daily",
  "weekdays",
  "weekly",
  "monthly",
] as const;
type Frequency = (typeof frequencies)[number];

interface Schedule {
  day: number;
  frequency: Frequency;
  hour: number;
  interval: number;
  minute: number;
  weekday: number;
}

const expressionFor = ({
  day,
  frequency,
  hour,
  interval,
  minute,
  weekday,
}: Schedule) => {
  switch (frequency) {
    case "interval":
      return interval === 1 ? "* * * * *" : `*/${interval} * * * *`;
    case "hourly":
      return `${minute} * * * *`;
    case "daily":
      return `${minute} ${hour} * * *`;
    case "weekdays":
      return `${minute} ${hour} * * 1-5`;
    case "weekly":
      return `${minute} ${hour} * * ${weekday}`;
    case "monthly":
      return `${minute} ${hour} ${day} * *`;
  }
};

const range = (count: number, start = 0) =>
  Array.from({ length: count }, (_, index) => String(index + start));

// Only offer steps that also keep the interval across the hour boundary.
const choices: Record<keyof Schedule, readonly string[]> = {
  day: range(31, 1),
  frequency: frequencies,
  hour: range(24),
  interval: ["1", "2", "3", "4", "5", "6", "10", "12", "15", "20", "30"],
  minute: range(60),
  weekday: ["1", "2", "3", "4", "5", "6", "0"],
};

const clockLabel = (value: string) => value.padStart(2, "0");

/** Options for a local, five-field cron expression preview. */
export interface CronBuilderProps {
  /** Extra classes for the fieldset. */
  className?: string;
  /** Initial recurrence. Defaults to daily at 03:00. */
  defaultFrequency?: Frequency;
  /** Receives the complete expression after each user edit. */
  onValueChange?: (expression: string) => void;
}

/**
 * Build and copy a schedule without changing any registered job. Load the
 * admin.advanced.cron and core.global message namespaces on the route.
 * @example <CronBuilder defaultFrequency="weekly" onValueChange={setSchedule} />
 */
export const CronBuilder = ({
  className,
  defaultFrequency = "daily",
  onValueChange,
}: CronBuilderProps) => {
  const id = useId();
  const t = useTranslations("admin.advanced.cron.builder");
  const format = useFormatter();
  const [schedule, setSchedule] = useState<Schedule>({
    day: 1,
    frequency: defaultFrequency,
    hour: 3,
    interval: 15,
    minute: 0,
    weekday: 1,
  });
  const { frequency } = schedule;
  const expression = expressionFor(schedule);

  const update = (field: keyof Schedule, value: string) => {
    const next = {
      ...schedule,
      [field]: field === "frequency" ? value : Number(value),
    };
    setSchedule(next);
    onValueChange?.(expressionFor(next));
  };

  const select = (
    field: keyof Schedule,
    label: (value: string) => string = String,
  ) => (
    <div className="grid min-w-0 flex-auto gap-1.5" key={field}>
      <label className="text-sm font-medium" htmlFor={`${id}-${field}`}>
        {t(field)}
      </label>
      <NativeSelect
        className="w-full"
        id={`${id}-${field}`}
        onChange={event => update(field, event.currentTarget.value)}
        value={schedule[field]}
      >
        {choices[field].map(value => (
          <NativeSelectOption key={value} value={value}>
            {label(value)}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  );

  return (
    <fieldset
      aria-describedby={`${id}-help`}
      className={cn("min-w-0", className)}
      data-slot="cron-builder"
    >
      <legend className="font-medium">{t("title")}</legend>
      <p className="text-muted-foreground mt-1 text-sm" id={`${id}-help`}>
        {t("help")}
      </p>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        {select("frequency", value => t(`options.${value as Frequency}`))}
        {frequency === "interval" && select("interval")}
        {frequency === "weekly" &&
          select("weekday", value =>
            // 1 January 2023 was a Sunday. Keep the label independent of the client zone.
            format.dateTime(new Date(Date.UTC(2023, 0, 1 + Number(value))), {
              timeZone: "UTC",
              weekday: "long",
            }),
          )}
        {frequency === "monthly" && select("day")}
        {frequency !== "interval" &&
          frequency !== "hourly" &&
          select("hour", clockLabel)}
        {frequency !== "interval" && select("minute", clockLabel)}
        <div className="bg-muted text-foreground flex min-h-10 flex-auto flex-wrap items-center justify-between gap-2 rounded-md py-1 ps-3 pe-1">
          <output
            aria-label={t("expression")}
            className="font-mono text-sm select-all"
            dir="ltr"
          >
            {expression}
          </output>
          <CopyButton content={expression} key={expression} size="sm" />
        </div>
      </div>
      {frequency === "monthly" && schedule.day > 28 && (
        <p className="text-muted-foreground mt-2 text-sm" role="status">
          {t("short_month")}
        </p>
      )}
    </fieldset>
  );
};
