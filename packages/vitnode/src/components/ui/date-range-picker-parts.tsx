import React from "react";
import { rangeContainsModifiers } from "react-day-picker";
import { useLocale, useTranslations } from "use-intl";

import { useIsMobile } from "@/hooks/use-mobile";

import type {
  DateRangeCompare,
  DateRangePickerProps,
  DateRangeValue,
} from "./date-range-picker";

import { dayCount, quickRanges, startOfMonth } from "./date-range-picker-utils";
import { NativeSelect, NativeSelectOption } from "./native-select";
import { SlidingNumber } from "./sliding-number";
import { ToggleGroup, ToggleGroupItem } from "./toggle-group";

interface PresetChoice {
  disabled: boolean;
  key: string;
  label: string;
  range?: DateRangeValue;
  select?: () => void;
}

/** The given presets, or the default reporting periods, resolved to dates. */
export const usePresetChoices = <TKey extends string>({
  disabledDays,
  endMonth,
  onPresetSelect,
  presets,
  reference,
  startMonth,
}: Pick<
  DateRangePickerProps<TKey>,
  "disabledDays" | "endMonth" | "onPresetSelect" | "presets" | "startMonth"
> & {
  reference: Date;
}): PresetChoice[] => {
  const t = useTranslations("core.global");

  return React.useMemo(() => {
    const entries: Omit<PresetChoice, "disabled">[] =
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
};

export const PresetList = ({
  activeKey,
  choices,
  onSelect,
}: {
  activeKey: string | undefined;
  choices: readonly PresetChoice[];
  onSelect: (choice: PresetChoice) => void;
}) => {
  const t = useTranslations("core.global");

  return (
    <div
      aria-label={t("calendar.presets")}
      className="flex min-w-0 flex-nowrap gap-0.5 overflow-x-auto border-b p-1.5 md:w-38 md:shrink-0 md:flex-col md:border-e md:border-b-0"
      role="group"
    >
      {choices.map(choice => (
        <button
          aria-pressed={choice.key === activeKey}
          className="text-muted-foreground hover:bg-foreground/5 hover:text-foreground aria-pressed:bg-accent aria-pressed:text-accent-foreground focus-visible:outline-ring ease-fluid min-h-8 shrink-0 cursor-pointer rounded-sm px-2.5 text-start whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 disabled:pointer-events-none disabled:opacity-50 aria-pressed:font-medium md:whitespace-normal pointer-coarse:min-h-11"
          disabled={choice.disabled}
          key={choice.key}
          onClick={() => onSelect(choice)}
          type="button"
        >
          {choice.label}
        </button>
      ))}
    </div>
  );
};

/** The picked or previewed dates and how many days they span. */
export const RangeSummary = ({
  describe,
  range,
}: {
  describe: (range: DateRangeValue) => string;
  range: DateRangeValue | undefined;
}) => {
  const t = useTranslations("core.global");
  const locale = useLocale();
  const dayFormat = React.useMemo(
    () =>
      new Intl.NumberFormat(locale, {
        style: "unit",
        unit: "day",
        unitDisplay: "long",
      }),
    [locale],
  );

  return (
    <div aria-live="polite" className="text-foreground tabular-nums">
      {range ? (
        <>
          <span className="sr-only">
            {describe(range)} ·{" "}
            {t("calendar.range_days", { count: dayCount(range) })}
          </span>
          <span aria-hidden className="flex flex-wrap items-center gap-x-2">
            {describe(range)}
            <SlidingNumber
              className="text-muted-foreground text-xs whitespace-pre"
              formatter={dayFormat}
              value={dayCount(range)}
            />
          </span>
        </>
      ) : (
        t("calendar.pick_range")
      )}
    </div>
  );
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

export const ComparisonControl = ({
  comparison,
  describe,
  mode,
  onModeChange,
}: {
  comparison: DateRangeValue | null;
  describe: (range: DateRangeValue) => string;
  mode: DateRangeCompare;
  onModeChange: (mode: DateRangeCompare) => void;
}) => {
  const t = useTranslations("core.global");

  return (
    <>
      <CompareOptions mode={mode} onChange={onModeChange} />
      <div aria-live="polite" className="min-h-4 text-xs tabular-nums">
        {comparison && (
          <span className="motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150">
            {t("calendar.compared_with", {
              range: describe(comparison),
            })}
          </span>
        )}
      </div>
    </>
  );
};
