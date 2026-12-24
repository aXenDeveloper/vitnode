import { FormControl, FormMessage } from "@/components/ui/form";
import { TimePicker, type TimePickerProps } from "@/components/ui/time-picker";

import type { ItemAutoFormComponentProps } from "../auto-form";

import { AutoFormDesc } from "../common/desc";
import { AutoFormLabel } from "../common/label";

/**
 * A local `HH:mm` string field for AutoForm. Clearing stores `undefined`
 * (or an empty string when the schema requests `clearsToEmpty`).
 * Use `z.iso.time({ precision: -1 })` for minute precision.
 *
 * @example
 * <AutoFormTimePicker {...props} label="Send at" min="08:00" max="18:00" />
 */
export const AutoFormTimePicker = ({
  label,
  labelRight,
  description,
  tip,
  field,
  otherProps: { clearsToEmpty, isOptional },
  onChange,
  onBlur,
  // oxlint-disable-next-line no-unused-vars
  itemParams,
  // oxlint-disable-next-line no-unused-vars
  multiLang,
  // oxlint-disable-next-line no-unused-vars
  children,
  ...props
}: ItemAutoFormComponentProps &
  Omit<
    TimePickerProps,
    "children" | "defaultValue" | "id" | "name" | "value"
  >) => (
  <>
    {!!label && (
      <AutoFormLabel isOptional={isOptional} labelRight={labelRight} tip={tip}>
        {label}
      </AutoFormLabel>
    )}
    <FormControl>
      <TimePicker
        aria-required={!isOptional}
        disabled={field.disabled}
        name={field.name}
        onBlur={event => {
          field.onBlur();
          onBlur?.(event);
        }}
        onChange={time => {
          const value = time ?? (clearsToEmpty ? "" : undefined);
          field.onChange(value);
          onChange?.(value);
        }}
        value={typeof field.value === "string" ? field.value : undefined}
        {...props}
      />
    </FormControl>
    {!!description && <AutoFormDesc>{description}</AutoFormDesc>}
    <FormMessage />
  </>
);
