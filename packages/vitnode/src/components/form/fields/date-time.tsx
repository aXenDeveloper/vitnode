import type React from "react";

import { FormControl } from "@/components/ui/form";
import { Input } from "@/components/ui/input";

import type { ItemAutoFormComponentProps } from "../auto-form";

import { AutoFormFieldFrame } from "../common/field-frame";

/** `2026-08-02T10:00:00.000Z` -> `2026-08-02T10:00`, what the input expects. */
const toInputValue = (value: unknown): string => {
  if (typeof value !== "string" || value === "") return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  const pad = (part: number) => String(part).padStart(2, "0");

  return `${String(date.getFullYear()).padStart(4, "0")}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

/**
 * A native `datetime-local` input for an `AutoForm` date-time field. Shows
 * the value in the browser's time zone and stores it as an ISO string in UTC;
 * clearing it stores `null` (`""` when `otherProps.clearsToEmpty` is set, as the Content Engine does for
 * optional, non-nullable fields). Spread the
 * props `AutoForm` passes and add a `label`; your own `onChange` and `onBlur`
 * run after the form value updates.
 */
export const AutoFormDateTime = ({
  label,
  labelRight,
  description,
  tip,
  field,
  itemParams: _itemParams,
  multiLang: _multiLang,
  otherProps: { clearsToEmpty, isOptional },
  onBlur,
  onChange,
  ...props
}: ItemAutoFormComponentProps &
  Omit<React.ComponentProps<typeof Input>, "type" | "value">) => {
  const cleared = clearsToEmpty ? "" : null;

  return (
    <AutoFormFieldFrame
      description={description}
      isOptional={isOptional}
      label={label}
      labelRight={labelRight}
      tip={tip}
    >
      <FormControl>
        <Input
          onBlur={event => {
            field.onBlur();
            onBlur?.(event);
          }}
          onChange={event => {
            const { value } = event.target;
            const date = value === "" ? null : new Date(value);
            field.onChange(
              date && !Number.isNaN(date.getTime())
                ? date.toISOString()
                : cleared,
            );
            onChange?.(event);
          }}
          type="datetime-local"
          value={toInputValue(field.value)}
          {...props}
        />
      </FormControl>
    </AutoFormFieldFrame>
  );
};
