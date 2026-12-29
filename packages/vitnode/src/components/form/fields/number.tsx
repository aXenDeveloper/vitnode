import { cn } from "cn";
import React from "react";

import { FormControl, useFormField } from "@/components/ui/form";
import {
  NumberField,
  NumberFieldDecrement,
  NumberFieldGroup,
  NumberFieldIncrement,
  NumberFieldInput,
} from "@/components/ui/number-field";

import type { ItemAutoFormComponentProps } from "../auto-form";

import { AutoFormFieldFrame } from "../common/field-frame";

type AutoFormNumberProps = ItemAutoFormComponentProps &
  Omit<
    React.ComponentProps<typeof NumberField>,
    "children" | "defaultValue" | "id" | "name" | "onValueChange" | "value"
  > & {
    placeholder?: string;
    /** Shown after the input, e.g. `MB` or `days`. */
    unitLabel?: React.ReactNode;
  };

/** A number input with steppers for an `AutoForm` number field. Spread the props `AutoForm` passes and add a `label`. */
export const AutoFormNumber = ({
  className,
  description,
  field,
  itemParams: _itemParams,
  label,
  labelRight,
  multiLang: _multiLang,
  otherProps: { isOptional },
  placeholder,
  tip,
  unitLabel,
  ...props
}: AutoFormNumberProps) => {
  const { formItemId } = useFormField();

  return (
    <AutoFormFieldFrame
      description={description}
      isOptional={isOptional}
      label={label}
      labelRight={labelRight}
      tip={tip}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <NumberField
          className={cn("w-48", className)}
          id={formItemId}
          name={field.name}
          onValueChange={value => {
            field.onChange(value);
          }}
          value={typeof field.value === "number" ? field.value : null}
          {...props}
        >
          <NumberFieldGroup>
            <NumberFieldDecrement />
            <FormControl>
              <NumberFieldInput
                onBlur={field.onBlur}
                placeholder={placeholder}
              />
            </FormControl>
            <NumberFieldIncrement />
          </NumberFieldGroup>
        </NumberField>

        {!!unitLabel && (
          <span className="text-muted-foreground text-sm">{unitLabel}</span>
        )}
      </div>
    </AutoFormFieldFrame>
  );
};
