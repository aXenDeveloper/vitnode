import {
  CalendarIcon,
  CaretDownIcon,
  CheckIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { rangeContainsModifiers } from "react-day-picker";
import { useLocale, useTranslations } from "use-intl";

import { useIsMobile } from "@/hooks/use-mobile";

import { Button } from "./button";
import { Calendar, type DateRange, type Matcher } from "./calendar";
import { toDateString } from "./calendar-utils";
import { Card, CardFooter, CardPanel } from "./card";
import {
  comparisonRange,
  dayCount,
  quickRanges,
  startOfMonth,
} from "./date-range-picker-utils";
import { NativeSelect, NativeSelectOption } from "./native-select";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import { SlidingNumber } from "./sliding-number";
import { ToggleGroup, ToggleGroupItem } from "./toggle-group";

/** A date range in local time, including both endpoints. */
export interface DateRangeValue {
  from: Date;
  to: Date;
}

/** Compare with the immediately preceding span or the same dates last year. */
export type DateRangeCompare = "off" | "previous" | "year";

/** A quick range. Provide a resolver for a draft or handle the key immediately. */
export interface DateRangePreset<TKey extends string = string> {
  /** Stable identifier passed to `onPresetSelect` for one-click filters. */
  key: TKey;
  /** Translated name shown in the preset list. */
  label: string;
  /** Resolve local dates for preview and confirmation with Apply range. */
  range?: (today: Date) => DateRangeValue;
}

/** Options for a controlled range and its trigger button. */
export type DateRangePickerProps<TKey extends string = string> = Omit<
  React.ComponentProps<"button">,
  "children" | "defaultValue" | "onChange" | "value"
> & {
  /** Key of the applied one-click preset, whose label replaces the trigger dates. */
  activePreset?: null | TKey;
  /** Popover alignment to the trigger. Defaults to `"end"`. */
  align?: "center" | "end" | "start";
  /** Show the comparison options and pass the comparison and mode on Apply. */
  compare?: boolean;
  /** Initial comparison when enabled. Defaults to `"previous"`. */
  defaultCompare?: DateRangeCompare;
  /** Days excluded from custom ranges and resolved presets. */
  disabledDays?: Matcher | Matcher[];
  /** The latest month the calendar can show. */
  endMonth?: Date;
  /** Called on Apply. When comparison is enabled, Off yields a null comparison. */
  onChange: (
    range: DateRangeValue,
    comparison?: DateRangeValue | null,
    mode?: DateRangeCompare,
  ) => void;
  /** Show a clear action for an applied range and handle its removal. */
  onClear?: () => void;
  /** Apply a preset without a `range` resolver immediately and close. */
  onPresetSelect?: (preset: TKey) => void;
  /** Text shown when the field is empty. */
  placeholder?: string;
  /** Defaults to translated reporting periods. Pass an empty array to hide them. */
  presets?: readonly DateRangePreset<TKey>[];
  /** The earliest month the calendar can show. */
  startMonth?: Date;
  /** Reference date for quick ranges and the calendar's today marker. */
  today?: Date;
  /** Applied range. Omit for an empty field. */
  value?: DateRangeValue;
};

const modes = ["off", "previous", "year"] as const;

const CompareOptions = ({
  mode,
  onChange,
}: {
  mode: DateRangeCompare;
  onChange: (mode: DateRangeCompare) => void;
}) => {
  const t = useTranslations("core.global.calendar");
  const mobile = useIsMobile();
  const select = (value: string | undefined) => {
    const next = modes.find(key => key === value);
    if (next) onChange(next);
  };

  return (
    <div className="flex items-center gap-2">
      <span>{t("compare")}</span>
      {mobile ? (
        <NativeSelect
          aria-label={t("compare")}
          className="min-w-0 flex-1"
          onChange={event => select(event.target.value)}
          size="sm"
          value={mode}
        >
          {modes.map(key => (
            <NativeSelectOption key={key} value={key}>
              {t(key)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      ) : (
        <ToggleGroup
          aria-label={t("compare")}
          onValueChange={([next]) => select(next)}
          size="sm"
          value={[mode]}
        >
          {modes.map(key => (
            <ToggleGroupItem key={key} value={key}>
              {t(key)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}
    </div>
  );
};

const sameDates = (a: DateRangeValue, b: DateRangeValue) =>
  toDateString(a.from) === toDateString(b.from) &&
  toDateString(a.to) === toDateString(b.to);

const RangePanel = <TKey extends string>({
  activePreset,
  compare,
  defaultCompare = "previous",
  disabledDays,
  endMonth,
  onChange,
  onClear,
  onPresetSelect,
  presets,
  startMonth,
  today,
  value,
  close,
  describe,
}: DateRangePickerProps<TKey> & {
  close: () => void;
  describe: (range: DateRangeValue) => string;
}) => {
  const t = useTranslations("core.global");
  const locale = useLocale();
  const mobile = useIsMobile();
  const [reference] = React.useState(() => {
    const day = today ?? new Date();
    return new Date(day.getFullYear(), day.getMonth(), day.getDate());
  });
  const [mode, setMode] = React.useState(defaultCompare);
  const [draft, setDraft] = React.useState<DateRange | undefined>(value);
  const [hover, setHover] = React.useState<Date>();
  const months = mobile ? 1 : 2;
  const firstMonth = (day: Date) => {
    const month = startOfMonth(day, 1 - months);
    return startMonth && month < startOfMonth(startMonth)
      ? startOfMonth(startMonth)
      : month;
  };
  const [month, setMonth] = React.useState(() =>
    firstMonth(
      value?.to ?? (endMonth && endMonth < reference ? endMonth : reference),
    ),
  );
  const dayFormat = React.useMemo(
    () =>
      new Intl.NumberFormat(locale, {
        style: "unit",
        unit: "day",
        unitDisplay: "long",
      }),
    [locale],
  );
  const choices = React.useMemo(() => {
    const entries: {
      key: string;
      label: string;
      range?: DateRangeValue;
      select?: () => void;
    }[] =
      presets?.map(preset => ({
        ...preset,
        range: preset.range?.(reference),
        select: onPresetSelect ? () => onPresetSelect(preset.key) : undefined,
      })) ??
      (Object.keys(quickRanges) as (keyof typeof quickRanges)[]).map(key => ({
        key,
        label: t(`calendar.${key}`),
        range: quickRanges[key](reference),
        select: undefined,
      }));
    return entries.map(item => {
      const { range } = item;
      const disabled = range
        ? range.from > range.to ||
          (!!startMonth &&
            startOfMonth(range.from) < startOfMonth(startMonth)) ||
          (!!endMonth && startOfMonth(range.to) > startOfMonth(endMonth)) ||
          (!!disabledDays && rangeContainsModifiers(range, disabledDays))
        : !item.select;
      return { ...item, disabled };
    });
  }, [
    presets,
    onPresetSelect,
    reference,
    t,
    startMonth,
    endMonth,
    disabledDays,
  ]);

  const selected =
    draft?.from && draft.to ? { from: draft.from, to: draft.to } : undefined;
  const candidate =
    draft?.from && !draft.to && hover
      ? {
          from: hover < draft.from ? hover : draft.from,
          to: hover < draft.from ? draft.from : hover,
        }
      : undefined;
  const preview =
    candidate && disabledDays && rangeContainsModifiers(candidate, disabledDays)
      ? undefined
      : candidate;
  const shown = preview ?? selected;
  const comparison = compare && shown ? comparisonRange(shown, mode) : null;
  const active =
    selected &&
    choices.find(item =>
      item.range
        ? sameDates(selected, item.range)
        : item.key === activePreset && !!value && sameDates(selected, value),
    );
  const previewDay = (day: Date) => {
    if (draft?.from && !draft.to) setHover(day);
  };

  return (
    <Card className="shrink-0" variant="secondary">
      <CardPanel>
        <div className="flex min-w-0 flex-col md:flex-row">
          {choices.length > 0 && (
            <div
              aria-label={t("calendar.presets")}
              className="flex min-w-0 flex-nowrap gap-0.5 overflow-x-auto border-b p-1.5 md:w-38 md:shrink-0 md:flex-col md:border-e md:border-b-0"
              role="group"
            >
              {choices.map(({ key, label, range, select, disabled }) => (
                <button
                  aria-pressed={key === active?.key}
                  className="text-muted-foreground hover:bg-foreground/5 hover:text-foreground aria-pressed:bg-accent aria-pressed:text-accent-foreground focus-visible:outline-ring ease-fluid min-h-8 shrink-0 cursor-pointer rounded-sm px-2.5 text-start whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 disabled:pointer-events-none disabled:opacity-50 aria-pressed:font-medium md:whitespace-normal pointer-coarse:min-h-11"
                  disabled={disabled}
                  key={key}
                  onClick={() => {
                    if (range) {
                      setDraft(range);
                      setHover(undefined);
                      setMonth(firstMonth(range.to));
                    } else {
                      select?.();
                      close();
                    }
                  }}
                  type="button"
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <div className="flex min-w-0 flex-1 justify-center">
            <Calendar
              autoFocus
              className="max-w-full [--cell-size:min(--spacing(10),calc((100vw-4rem)/7))] md:[--cell-size:--spacing(8)]"
              disabled={disabledDays}
              endMonth={endMonth}
              excludeDisabled
              fixedWeeks
              mode="range"
              modifiers={{
                comparison: comparison ?? false,
                preview: preview ?? false,
              }}
              modifiersClassNames={{
                comparison:
                  "not-data-[selected=true]:bg-muted not-data-[selected=true]:text-muted-foreground rounded-none first:rounded-s-sm last:rounded-e-sm",
                preview:
                  "not-data-[selected=true]:bg-primary/15 not-data-[selected=true]:text-foreground rounded-none first:rounded-s-sm last:rounded-e-sm",
              }}
              month={month}
              numberOfMonths={months}
              onDayBlur={() => setHover(undefined)}
              onDayFocus={previewDay}
              onDayMouseEnter={previewDay}
              onDayMouseLeave={() => setHover(undefined)}
              onMonthChange={setMonth}
              onSelect={next => {
                setHover(undefined);
                setDraft(next);
              }}
              required
              resetOnSelect
              selected={draft}
              showOutsideDays={false}
              startMonth={startMonth}
              today={reference}
            />
          </div>
        </div>
      </CardPanel>
      <CardFooter className="block px-2 pt-3 pb-2 text-sm">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div className="flex w-full min-w-0 flex-col gap-1.5 md:w-auto">
            <div aria-live="polite" className="text-foreground tabular-nums">
              {shown ? (
                <>
                  <span className="sr-only">
                    {describe(shown)} ·{" "}
                    {t("calendar.range_days", { count: dayCount(shown) })}
                  </span>
                  <span
                    aria-hidden
                    className="flex flex-wrap items-center gap-x-2"
                  >
                    {describe(shown)}
                    <SlidingNumber
                      className="text-muted-foreground text-xs whitespace-pre"
                      formatter={dayFormat}
                      value={dayCount(shown)}
                    />
                  </span>
                </>
              ) : (
                t("calendar.pick_range")
              )}
            </div>
            {compare && (
              <>
                <CompareOptions mode={mode} onChange={setMode} />
                <div
                  aria-live="polite"
                  className="min-h-4 text-xs tabular-nums"
                >
                  {comparison && (
                    <span className="motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150">
                      {t("calendar.compared_with", {
                        range: describe(comparison),
                      })}
                    </span>
                  )}
                </div>
              </>
            )}
          </div>
          <div className="ms-auto flex max-w-full flex-wrap justify-end gap-2">
            {onClear && value && (
              <Button
                onClick={() => {
                  onClear();
                  close();
                }}
                size="sm"
                variant="ghost"
              >
                <XIcon aria-hidden />
                {t("calendar.clear_dates")}
              </Button>
            )}
            <Button onClick={close} size="sm" variant="ghost">
              {t("cancel")}
            </Button>
            <Button
              disabled={!selected}
              onClick={() => {
                if (!selected) return;
                if (compare) onChange(selected, comparison, mode);
                else onChange(selected);
                close();
              }}
              size="sm"
            >
              <CheckIcon aria-hidden />
              {t("calendar.apply_range")}
            </Button>
          </div>
        </div>
      </CardFooter>
    </Card>
  );
};

/**
 * Controlled date range with a draft calendar, local presets and optional comparison.
 * Apply commits both endpoints. Cancel and Escape discard all pending changes.
 * @example
 * <DateRangePicker compare onChange={setRange} value={range} />
 */
export const DateRangePicker = <TKey extends string = string>({
  align = "end",
  className,
  onBlur,
  placeholder,
  onChange,
  onClear,
  onPresetSelect,
  activePreset,
  compare,
  defaultCompare,
  disabledDays,
  endMonth,
  presets,
  startMonth,
  today,
  value,
  ...props
}: DateRangePickerProps<TKey>) => {
  const t = useTranslations("core.global.calendar");
  const locale = useLocale();
  const [open, setOpen] = React.useState(false);
  const [appliedMode, setAppliedMode] = React.useState(defaultCompare);
  const format = React.useMemo(
    () => new Intl.DateTimeFormat(locale, { dateStyle: "medium" }),
    [locale],
  );
  const describe = (range: DateRangeValue) =>
    format.formatRange(range.from, range.to).replace(/[\u2009\u202f]/g, " ");
  const presetLabel = presets?.find(
    preset => preset.key === activePreset,
  )?.label;

  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger
        render={
          <Button
            className={cn(
              "max-w-full min-w-0 justify-start font-normal tabular-nums",
              className,
            )}
            onBlur={event => {
              if (!open) onBlur?.(event);
            }}
            variant="outline"
            {...props}
          />
        }
      >
        <CalendarIcon
          aria-hidden
          className="text-muted-foreground"
          weight="duotone"
        />
        <span className={cn("truncate", !value && "text-muted-foreground")}>
          {presetLabel ??
            (value ? describe(value) : (placeholder ?? t("pick_range")))}
        </span>
        <CaretDownIcon
          aria-hidden
          className="text-muted-foreground ease-fluid ms-auto size-3.5 transition-transform duration-150 group-aria-expanded/button:rotate-180 motion-reduce:transition-none"
        />
      </PopoverTrigger>
      <PopoverContent
        align={align}
        aria-label={t("pick_range")}
        className={cn(
          "w-88 gap-0 p-0 md:w-164",
          presets?.length === 0 && "md:w-128",
        )}
      >
        <RangePanel
          activePreset={activePreset}
          close={() => setOpen(false)}
          compare={compare}
          defaultCompare={appliedMode}
          describe={describe}
          disabledDays={disabledDays}
          endMonth={endMonth}
          onChange={(range, ...details) => {
            if (details[1]) setAppliedMode(details[1]);
            onChange(range, ...details);
          }}
          onClear={onClear}
          onPresetSelect={onPresetSelect}
          presets={presets}
          startMonth={startMonth}
          today={today}
          value={value}
        />
      </PopoverContent>
    </Popover>
  );
};
