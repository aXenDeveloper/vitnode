import { cn } from "cn";
import React from "react";
import {
  type DateTimeFormatOptions,
  useFormatter,
  useLocale,
  useNow,
  useTranslations,
} from "use-intl";

import { StepText } from "@/components/step-transition";

import { AutoHeight } from "./auto-height";
import {
  CRON_FIELDS,
  type CronField,
  type CronFrequency,
  cronFrequency,
  type CronSchedule,
  evenStep,
  isUnbroken,
  nextCronWeek,
  readCron,
  readCronField,
  runsOnDay,
  splitCron,
} from "./cron-builder-utils";
import { Input } from "./input";
import { SlidingNumber } from "./sliding-number";
import { countFormatter } from "./sliding-number-utils";
import { ToggleGroup, ToggleGroupItem } from "./toggle-group";
import { ValueSwap } from "./value-swap";

const DEFAULT_EXPRESSION = "0 3 * * *";

const DEFAULT_PRESETS = [
  { name: "hourly", value: "0 * * * *" },
  { name: "daily", value: DEFAULT_EXPRESSION },
  { name: "weekdays", value: "0 9 * * 1-5" },
  { name: "monthly", value: "0 9 1 * *" },
] as const;

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const MINUTES = Array.from({ length: 60 }, (_, minute) => minute);
/** The longest list that still reads as a sentence. */
const LIST_LIMIT = 6;
const TIMES_LIMIT = 4;
/** Hours beside a lone run that its time is written over. */
const TIME_LABEL_HOURS = 7;

type Dates = readonly Date[];

/** One phrase of the description, lit with the fields it comes from. */
interface Phrase {
  fields: CronField[];
  text: string;
}

// Server and browser ICU builds disagree on the spaces inside dates.
const plainSpaces = (text: string) =>
  text.replace(/[\u2009\u202f\u00a0]/g, " ");

const useCronFormat = () => {
  const format = useFormatter();
  const date = (value: Date, options: DateTimeFormatOptions) =>
    plainSpaces(format.dateTime(value, { ...options, timeZone: "UTC" }));

  return {
    day: (value: Date) => date(value, { day: "numeric", weekday: "short" }),
    hour: (hour: number) =>
      date(new Date(Date.UTC(2023, 0, 1, hour)), { hour: "numeric" }),
    list: (items: string[]) => plainSpaces(format.list(items)),
    month: (month: number) =>
      date(new Date(Date.UTC(2023, month - 1, 1)), { month: "long" }),
    time: (hour: number, minute: number) =>
      date(new Date(Date.UTC(2023, 0, 1, hour, minute)), {
        hour: "numeric",
        minute: "2-digit",
      }),
    week: (days: Dates) =>
      plainSpaces(
        format.dateTimeRange(days[0], days[6], {
          day: "numeric",
          month: "short",
          timeZone: "UTC",
        }),
      ),
    // 1 January 2023 was a Sunday.
    weekday: (weekday: number) =>
      date(new Date(Date.UTC(2023, 0, 1 + weekday)), { weekday: "long" }),
  };
};

const useCronPhrases = () => {
  const t = useTranslations("admin.advanced.cron.builder.words");
  const format = useCronFormat();

  const timePhrases = ({ hour, minute }: CronSchedule["values"]): Phrase[] => {
    if (hour.length * minute.length <= TIMES_LIMIT) {
      const times = hour.flatMap(h => minute.map(m => format.time(h, m)));

      return [
        {
          fields: ["minute", "hour"],
          text: t("at", { times: format.list(times) }),
        },
      ];
    }

    const minuteStep = evenStep(minute, 60);
    const hourStep = evenStep(hour, 24);
    const past = `:${String(minute[0]).padStart(2, "0")}`;
    if (minute.length === 1 && hourStep !== null) {
      return [
        {
          fields: ["minute", "hour"],
          text: t("hours", { count: hourStep, minute: past }),
        },
      ];
    }

    const phrases: Phrase[] = [
      {
        fields: ["minute"],
        text:
          minute.length === 1
            ? t("hours", { count: 1, minute: past })
            : minuteStep !== null
              ? t("minutes", { count: minuteStep })
              : minute.length <= LIST_LIMIT
                ? t("at_minutes", { minutes: format.list(minute.map(String)) })
                : t("times_an_hour", { count: minute.length }),
      },
    ];
    if (hour.length === 24) return phrases;

    return [
      ...phrases,
      {
        fields: ["hour"],
        text:
          hour.length > 1 && isUnbroken(hour)
            ? t("time_range", {
                from: format.time(hour[0], minute[0]),
                to: format.time(hour.at(-1) ?? 0, minute.at(-1) ?? 0),
              })
            : hour.length <= LIST_LIMIT
              ? t("in_hours", { hours: format.list(hour.map(format.hour)) })
              : t("hours_a_day", { count: hour.length }),
      },
    ];
  };

  const weekdayText = (weekday: number[]) => {
    // Monday first, so a weekend is the last two days and not both ends.
    const days = weekday.map(day => day || 7).sort((a, b) => a - b);
    if (days.length > 2 && isUnbroken(days)) {
      return t("day_range", {
        from: format.weekday(days[0]),
        to: format.weekday(days.at(-1) ?? 0),
      });
    }

    return t("on_weekdays", { days: format.list(days.map(format.weekday)) });
  };

  const dayText = (day: number[]) => {
    if (day.length > LIST_LIMIT && isUnbroken(day)) {
      return t("month_day_range", { from: day[0], to: day.at(-1) ?? 0 });
    }
    if (day.length > LIST_LIMIT)
      return t("days_a_month", { count: day.length });

    return t("on_days", {
      count: day.length,
      days: format.list(day.map(value => t("day", { day: value }))),
    });
  };

  return ({ matchesEitherDay, values }: CronSchedule): Phrase[] => {
    const phrases = timePhrases(values);
    const everyDay = values.day.length === 31;
    const everyWeekday = values.weekday.length === 7;

    if (matchesEitherDay && !everyDay && !everyWeekday) {
      phrases.push({
        fields: ["day", "weekday"],
        text: t("either", {
          days: dayText(values.day),
          weekdays: weekdayText(values.weekday),
        }),
      });
    } else if (!matchesEitherDay) {
      if (!everyDay)
        phrases.push({ fields: ["day"], text: dayText(values.day) });
      if (!everyWeekday) {
        phrases.push({
          fields: ["weekday"],
          text: weekdayText(values.weekday),
        });
      }
    }
    if (values.month.length < 12) {
      const { month } = values;
      phrases.push({
        fields: ["month"],
        text:
          month.length > 2 && isUnbroken(month)
            ? t("day_range", {
                from: format.month(month[0]),
                to: format.month(month.at(-1) ?? 0),
              })
            : t("in_months", { months: format.list(month.map(format.month)) }),
      });
    }
    if (phrases.length === 1 && values.hour.length < 24) {
      phrases.push({ fields: ["day", "weekday"], text: t("every_day") });
    }

    return phrases;
  };
};

const Frequency = ({ frequency }: { frequency: CronFrequency }) => {
  const t = useTranslations("admin.advanced.cron.builder.runs");
  const formatter = countFormatter(useLocale(), false);
  const { count, unit } = frequency;

  return (
    <>
      {t.rich(unit, {
        count,
        n: () => <SlidingNumber formatter={formatter} value={count} />,
        year: frequency.unit === "year" ? String(frequency.year) : "",
      })}
    </>
  );
};

/** Rounds only the outer corners of a band made of neighbouring strips. */
const Bands = ({
  className,
  isLit,
  side,
  size,
}: {
  className: string;
  isLit: (index: number) => boolean;
  side: "column" | "row";
  size: number;
}) => (
  <span aria-hidden className={cn("absolute inset-0 grid", className)}>
    {HOURS.slice(0, size).map(index => (
      <span
        className={cn(
          "bg-primary/12 dark:bg-primary/20 ease-fluid opacity-0 transition-opacity duration-200 data-lit:opacity-100 motion-reduce:transition-none",
          !isLit(index - 1) &&
            (side === "column" ? "rounded-s-sm" : "rounded-t-sm"),
          !isLit(index + 1) &&
            (side === "column" ? "rounded-e-sm" : "rounded-b-sm"),
        )}
        data-lit={isLit(index) ? "" : undefined}
        key={index}
      />
    ))}
  </span>
);

const axisClassName =
  "text-muted-foreground data-lit:text-foreground transition-colors duration-150 motion-reduce:transition-none";

/** Seven days by 24 hours, with a dot in every hour that has a run. */
const WeekPicture = ({
  active,
  days,
  label,
  schedule,
}: {
  active: CronField | null;
  days: Dates;
  label: string;
  schedule: CronSchedule;
}) => {
  const t = useTranslations("admin.advanced.cron.builder");
  const format = useCronFormat();
  const { values } = schedule;
  const hasRuns = days.map(day => runsOnDay(schedule, day));
  const isHourLit = (hour: number) =>
    active === "hour" && values.hour.includes(hour);
  const isDayLit = (index: number) => {
    const day = days.at(index);
    if (index < 0 || !day) return false;
    if (active === "day") return values.day.includes(day.getUTCDate());
    if (active === "month") return values.month.includes(day.getUTCMonth() + 1);

    return active === "weekday" && values.weekday.includes(day.getUTCDay());
  };

  const loneRun =
    hasRuns.filter(Boolean).length === 1 &&
    values.hour.length === 1 &&
    values.minute.length === 1
      ? {
          hour: values.hour[0],
          row: hasRuns.indexOf(true),
          text: format.time(values.hour[0], values.minute[0]),
        }
      : null;
  const isAfterRun = !!loneRun && loneRun.hour < 24 - TIME_LABEL_HOURS;
  const isUnderTime = (row: number, hour: number) =>
    !!loneRun &&
    loneRun.row === row &&
    hour !== loneRun.hour &&
    Math.abs(hour - loneRun.hour) < TIME_LABEL_HOURS &&
    hour > loneRun.hour === isAfterRun;

  return (
    <div
      aria-label={label}
      className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2.5 text-xs leading-4 tabular-nums"
      role="img"
      suppressHydrationWarning
    >
      <ValueSwap swapKey={String(days[0].getTime())}>
        <span className="grid auto-rows-[1.125rem] items-center whitespace-nowrap">
          {days.map((day, index) => (
            <span
              className={axisClassName}
              data-lit={isDayLit(index) ? "" : undefined}
              key={day.getTime()}
              suppressHydrationWarning
            >
              {format.day(day)}
            </span>
          ))}
        </span>
      </ValueSwap>
      <div className="relative" dir="ltr">
        <Bands
          className="grid-cols-24"
          isLit={isHourLit}
          side="column"
          size={24}
        />
        <Bands className="grid-rows-7" isLit={isDayLit} side="row" size={7} />
        <div className="relative grid auto-rows-[1.125rem] grid-cols-24">
          {days.flatMap((day, row) =>
            HOURS.map(hour => (
              <span className="grid place-items-center" key={`${row}:${hour}`}>
                <span
                  className={cn(
                    "bg-muted-foreground/45 ease-fluid data-run:bg-primary size-1.75 scale-30 rounded-full transition-[scale,background-color,opacity] duration-250 data-run:scale-100 motion-reduce:transition-none @sm:size-2.5 @sm:not-data-run:scale-20 forced-colors:data-run:bg-[Highlight]",
                    isUnderTime(row, hour) && "opacity-0",
                  )}
                  data-run={
                    hasRuns[row] && values.hour.includes(hour) ? "" : undefined
                  }
                />
              </span>
            )),
          )}
        </div>
        {loneRun && (
          <span
            className="absolute flex h-4.5 items-center px-1.5"
            style={{
              top: `calc(${loneRun.row} * 1.125rem)`,
              ...(isAfterRun
                ? { left: `${((loneRun.hour + 1) / 24) * 100}%` }
                : { right: `${((24 - loneRun.hour) / 24) * 100}%` }),
            }}
            suppressHydrationWarning
          >
            {loneRun.text}
          </span>
        )}
      </div>
      <span />
      <div
        className={cn(
          axisClassName,
          "grid grid-cols-4 pt-1 whitespace-nowrap @max-2xs:tracking-tighter",
        )}
        data-lit={active === "hour" ? "" : undefined}
        dir="ltr"
      >
        {[0, 6, 12, 18].map(hour => (
          <span key={hour} suppressHydrationWarning>
            {format.hour(hour)}
          </span>
        ))}
      </div>
      <span
        className={cn(axisClassName, "mt-3")}
        data-lit={active === "minute" ? "" : undefined}
      >
        {t("minute")}
      </span>
      <div className="relative mt-3 h-4" dir="ltr">
        <span className="bg-border absolute inset-x-0 top-1/2 h-px" />
        <span
          className="bg-primary/12 dark:bg-primary/20 absolute inset-0 rounded-sm opacity-0 transition-opacity duration-200 data-lit:opacity-100 motion-reduce:transition-none"
          data-lit={active === "minute" ? "" : undefined}
        />
        {MINUTES.map(minute => (
          <span
            className="bg-primary ease-fluid absolute top-1 h-2 w-0.5 scale-y-0 rounded-full opacity-0 transition-[scale,opacity] duration-250 data-run:scale-y-100 data-run:opacity-100 motion-reduce:transition-none"
            data-run={values.minute.includes(minute) ? "" : undefined}
            key={minute}
            style={{ left: `${(minute / 60) * 100}%` }}
          />
        ))}
      </div>
      <span />
      <div
        className={cn(axisClassName, "grid grid-cols-4")}
        data-lit={active === "minute" ? "" : undefined}
        dir="ltr"
      >
        {[":00", ":15", ":30", ":45"].map(minute => (
          <span key={minute}>{minute}</span>
        ))}
      </div>
    </div>
  );
};

/** A ready-made schedule above the picture. */
export interface CronPreset {
  /** Short visible name. */
  label: string;
  /** The five-field expression it fills in. */
  value: string;
}

/** Options for the cron expression editor. */
export interface CronBuilderProps {
  className?: string;
  /** The expression to start from. Defaults to daily at 03:00. */
  defaultValue?: string;
  /** Called after each edit, with `null` while a field can't be read. */
  onValueChange?: (expression: null | string) => void;
  /** Replaces the ready-made schedules. Four short names fit one row. */
  presets?: readonly CronPreset[];
  /**
   * IANA zone the scheduler runs in. Names the zone beside the week and
   * decides today's date. Runs always follow that zone's wall clock. Leave it
   * out when the zone is unknown: the week then says "server time".
   */
  timeZone?: string;
}

const dayInZone = (now: Date, timeZone: string | undefined) => {
  if (!timeZone) return new Date(Math.floor(now.getTime() / 864e5) * 864e5);
  const parts = new Intl.DateTimeFormat("en-US", {
    calendar: "gregory",
    day: "numeric",
    month: "numeric",
    numberingSystem: "latn",
    timeZone,
    year: "numeric",
  }).formatToParts(now);
  const part = (type: string) =>
    Number(parts.find(item => item.type === type)?.value);

  return new Date(Date.UTC(part("year"), part("month") - 1, part("day")));
};

/**
 * Edits a five-field cron expression and draws the next week it runs in. The
 * expression is spelled out in words, and the field in focus lights its share
 * of the picture. Fills its container: put it in a card. It never changes a
 * registered job. Load the `admin.advanced.cron` message namespace on the
 * route.
 * @example <CronBuilder defaultValue="0 3 * * 1" onValueChange={setSchedule} />
 */
export const CronBuilder = ({
  className,
  defaultValue = DEFAULT_EXPRESSION,
  onValueChange,
  presets,
  timeZone,
}: CronBuilderProps) => {
  const id = React.useId();
  const t = useTranslations("admin.advanced.cron.builder");
  const format = useCronFormat();
  const describe = useCronPhrases();
  const today = dayInZone(useNow(), timeZone);
  const inputs = React.useRef<(HTMLInputElement | null)[]>([]);
  const [fields, setFields] = React.useState<readonly string[]>(() => {
    const parts = splitCron(defaultValue);

    return parts.length === CRON_FIELDS.length
      ? parts
      : splitCron(DEFAULT_EXPRESSION);
  });
  const [active, setActive] = React.useState<CronField | null>(null);

  const expression = fields.join(" ");
  const schedule = readCron(fields);
  const week = schedule && nextCronWeek(schedule, today);
  // The picture keeps the last expression that made sense.
  const [shown, setShown] = React.useState(expression);
  if (week && shown !== expression) setShown(expression);
  const shownSchedule =
    readCron(splitCron(shown)) ?? readCron(splitCron(DEFAULT_EXPRESSION));
  const shownWeek = shownSchedule && nextCronWeek(shownSchedule, today);
  const wrongIndex = CRON_FIELDS.findIndex(
    (field, index) => !readCronField(fields[index], field),
  );

  const update = (next: readonly string[]) => {
    setFields(next);
    const read = readCron(next);
    onValueChange?.(read && nextCronWeek(read, today) ? read.expression : null);
  };

  const wrongField = CRON_FIELDS.at(wrongIndex);
  const hint =
    wrongIndex >= 0 && wrongField
      ? t("wrong", { field: t(wrongField), hint: t(`hints.${wrongField}`) })
      : !week
        ? t("never")
        : t(active ? `hints.${active}` : "paste");

  const phrases = shownSchedule ? describe(shownSchedule) : [];
  const sentence = phrases.map(phrase => phrase.text).join(", ");
  const skipsMonths =
    shownSchedule &&
    !shownSchedule.matchesEitherDay &&
    shownSchedule.values.day[0] > 28;

  return (
    <div
      className={cn("@container flex min-w-0 flex-col gap-5", className)}
      data-slot="cron-builder"
    >
      <ToggleGroup
        aria-label={t("presets.title")}
        className="grid w-full grid-cols-2 @sm:flex"
        onValueChange={([value]) => {
          if (typeof value === "string") update(splitCron(value));
        }}
        value={[expression]}
      >
        {(
          presets ??
          DEFAULT_PRESETS.map(({ name, value }) => ({
            label: t(`presets.${name}`),
            value,
          }))
        ).map(preset => (
          <ToggleGroupItem
            className="flex-1 px-2"
            key={preset.value}
            value={preset.value}
          >
            {preset.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      {shownSchedule && shownWeek && (
        <div
          className="flex flex-col gap-4 transition-opacity duration-200 data-stale:opacity-45 motion-reduce:transition-none"
          data-stale={week ? undefined : ""}
        >
          <div className="flex flex-col gap-1">
            <AutoHeight>
              <ValueSwap
                className="min-h-13 w-full items-start @lg:min-h-7"
                swapKey={shownSchedule.expression}
              >
                <span
                  className="block text-lg leading-snug font-medium text-pretty"
                  suppressHydrationWarning
                >
                  {phrases.map((phrase, index) => (
                    <span
                      className="data-dim:text-muted-foreground transition-colors duration-200 motion-reduce:transition-none"
                      data-dim={
                        active && !phrase.fields.includes(active)
                          ? ""
                          : undefined
                      }
                      key={phrase.fields.join()}
                      suppressHydrationWarning
                    >
                      {`${phrase.text}${index < phrases.length - 1 ? ", " : ""}`}
                    </span>
                  ))}
                </span>
              </ValueSwap>
            </AutoHeight>
            <p className="text-muted-foreground flex flex-col justify-between gap-x-3 text-sm @sm:flex-row">
              <span>
                <Frequency
                  frequency={cronFrequency(
                    shownSchedule,
                    (
                      shownWeek.find(
                        day => day >= today && runsOnDay(shownSchedule, day),
                      ) ?? today
                    ).getUTCFullYear(),
                  )}
                />
              </span>
              <span suppressHydrationWarning>
                {t("week", {
                  range: format.week(shownWeek),
                  zone: timeZone ?? t("server_time"),
                })}
              </span>
            </p>
          </div>
          <WeekPicture
            active={active}
            days={shownWeek}
            label={sentence}
            schedule={shownSchedule}
          />
        </div>
      )}

      <div className="flex flex-col gap-2">
        <div
          aria-label={t("expression")}
          className="grid grid-cols-5 gap-1 @sm:gap-2"
          dir="ltr"
          role="group"
        >
          {CRON_FIELDS.map((field, index) => (
            <div className="grid min-w-0 gap-1.5" key={field}>
              <label
                className={cn(
                  axisClassName,
                  "justify-self-center text-xs whitespace-nowrap @max-xs:tracking-tight",
                )}
                data-lit={active === field ? "" : undefined}
                htmlFor={`${id}-${field}`}
              >
                {t(field)}
              </label>
              <Input
                aria-describedby={`${id}-hint`}
                aria-invalid={index === wrongIndex || undefined}
                autoCapitalize="none"
                autoComplete="off"
                autoCorrect="off"
                className="px-1 text-center font-mono @max-2xs:px-0 @max-2xs:tracking-tighter pointer-coarse:h-11"
                enterKeyHint={index < 4 ? "next" : "done"}
                id={`${id}-${field}`}
                onBlur={() => setActive(null)}
                onChange={event =>
                  update(fields.with(index, event.currentTarget.value.trim()))
                }
                onFocus={() => setActive(field)}
                onKeyDown={event => {
                  if (event.key !== " ") return;
                  event.preventDefault();
                  const next = inputs.current[index + 1];
                  next?.focus();
                  next?.select();
                }}
                onPaste={event => {
                  const parts = splitCron(event.clipboardData.getData("text"));
                  if (parts.length !== CRON_FIELDS.length) return;
                  event.preventDefault();
                  update(parts);
                }}
                ref={node => {
                  inputs.current[index] = node;
                }}
                spellCheck={false}
                value={fields[index]}
              />
            </div>
          ))}
        </div>
        <p
          className={cn(
            "min-h-10 text-xs leading-5 transition-colors duration-150 motion-reduce:transition-none @sm:min-h-5",
            week ? "text-muted-foreground" : "text-destructive",
          )}
          id={`${id}-hint`}
          role="status"
        >
          <StepText>
            {week && !active && skipsMonths ? t("short_month") : hint}
          </StepText>
        </p>
      </div>
    </div>
  );
};
