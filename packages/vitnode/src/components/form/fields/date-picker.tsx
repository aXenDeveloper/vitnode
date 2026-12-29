import type React from "react";

import { parseDateString, toDateString } from "@/components/ui/calendar-utils";
import { DatePicker } from "@/components/ui/date-picker";
import { FormControl } from "@/components/ui/form";

import type { ItemAutoFormComponentProps } from "../auto-form";

import { AutoFormFieldFrame } from "../common/field-frame";

/**
 * A calendar picker for an `AutoForm` date field. Stores a local
 * `YYYY-MM-DD` string, or `undefined` when cleared. Spread the props
 * `AutoForm` passes and add a `label`.
 */
export const AutoFormDatePicker = ({
  label,
  labelRight,
  description,
  tip,
  field,
  onChange,
  allowClear,
  itemParams: _itemParams,
  multiLang: _multiLang,
  children: _children,
  otherProps: { isOptional },
  ...props
}: ItemAutoFormComponentProps &
  Omit<React.ComponentProps<typeof DatePicker>, "onChange" | "value"> & {
    /** Called after the form value changes, with the new `YYYY-MM-DD` string, or `undefined` when cleared. */
    onChange?: (value: string | undefined) => void;
  }) => (
  <AutoFormFieldFrame
    description={description}
    isOptional={isOptional}
    label={label}
    labelRight={labelRight}
    tip={tip}
  >
    <FormControl>
      <DatePicker
        allowClear={allowClear ?? isOptional}
        disabled={field.disabled}
        name={field.name}
        onBlur={field.onBlur}
        onChange={date => {
          const value = date ? toDateString(date) : undefined;
          field.onChange(value);
          onChange?.(value);
        }}
        value={parseDateString(field.value)}
        {...props}
      />
    </FormControl>
  </AutoFormFieldFrame>
);
