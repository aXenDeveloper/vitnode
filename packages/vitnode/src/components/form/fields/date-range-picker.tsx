import { cn } from "cn";

import { parseDateString, toDateString } from "@/components/ui/calendar-utils";
import {
  type DateRangeCompare,
  DateRangePicker,
  type DateRangePickerProps,
  type DateRangePreset,
  type DateRangeValue,
} from "@/components/ui/date-range-picker";
import { FormControl, FormMessage } from "@/components/ui/form";

import type { ItemAutoFormComponentProps } from "../auto-form";

import { AutoFormDesc } from "../common/desc";
import { AutoFormLabel } from "../common/label";

type DatePair = [from: string, to: string];

const asPair = ({ from, to }: DateRangeValue): DatePair => [
  toDateString(from),
  toDateString(to),
];

const parsePair = (pair: unknown): DateRangeValue | undefined => {
  if (!Array.isArray(pair)) return undefined;
  const from = parseDateString(pair[0]);
  const to = parseDateString(pair[1]);
  return from && to && from <= to ? { from, to } : undefined;
};

type AutoFormDateRangePickerProps = ItemAutoFormComponentProps &
  Omit<
    DateRangePickerProps,
    | "activePreset"
    | "id"
    | "name"
    | "onBlur"
    | "onChange"
    | "onClear"
    | "onPresetSelect"
    | "presets"
    | "value"
  > & {
    /** Show Clear dates for a populated field. Defaults to the schema's optional flag. */
    allowClear?: boolean;
    /** Receives the applied local date strings, or undefined when cleared. Only the first pair is stored. */
    onChange?: (
      dates: DatePair | undefined,
      comparison?: DatePair | null,
      mode?: DateRangeCompare,
    ) => void;
    /** Custom presets must resolve to dates so the form can store the pair. */
    presets?: readonly Required<DateRangePreset>[];
  };

/**
 * An inclusive AutoForm range stored as two local YYYY-MM-DD strings in start, end order.
 * Use `z.tuple([z.iso.date(), z.iso.date()])`. Optional fields clear to undefined.
 * @example
 * { id: "dates", component: props => <AutoFormDateRangePicker {...props} label="Report dates" /> }
 */
export const AutoFormDateRangePicker = ({
  label,
  labelRight,
  description,
  tip,
  field,
  onChange,
  allowClear,
  className,
  // oxlint-disable-next-line no-unused-vars
  itemParams,
  // oxlint-disable-next-line no-unused-vars
  multiLang,
  // oxlint-disable-next-line no-unused-vars
  children,
  otherProps: { isOptional },
  ...props
}: AutoFormDateRangePickerProps) => {
  const change: NonNullable<AutoFormDateRangePickerProps["onChange"]> = (
    dates,
    ...details
  ) => {
    field.onChange(dates);
    onChange?.(dates, ...details);
  };

  return (
    <>
      {!!label && (
        <AutoFormLabel
          isOptional={isOptional}
          labelRight={labelRight}
          tip={tip}
        >
          {label}
        </AutoFormLabel>
      )}
      <FormControl>
        <DateRangePicker
          align="start"
          className={cn("w-full", className)}
          disabled={field.disabled}
          name={field.name}
          onBlur={field.onBlur}
          onChange={(range, comparison, mode) => {
            if (mode)
              change(
                asPair(range),
                comparison ? asPair(comparison) : null,
                mode,
              );
            else change(asPair(range));
          }}
          onClear={
            (allowClear ?? isOptional) ? () => change(undefined) : undefined
          }
          value={parsePair(field.value)}
          {...props}
        />
      </FormControl>
      {!!description && <AutoFormDesc>{description}</AutoFormDesc>}
      <FormMessage />
    </>
  );
};
