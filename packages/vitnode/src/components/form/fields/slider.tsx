import type React from "react";

import { useFormField } from "@/components/ui/form";
import { Slider } from "@/components/ui/slider";

import type { ItemAutoFormComponentProps } from "../auto-form";

import { AutoFormFieldFrame } from "../common/field-frame";

type AutoFormSliderProps = ItemAutoFormComponentProps &
  Omit<
    React.ComponentProps<typeof Slider>,
    "defaultValue" | "id" | "name" | "onValueChange" | "value"
  >;

/**
 * A slider for an `AutoForm` number field, or a two-thumb range for a
 * `z.array(z.number())` field. Spread the props `AutoForm` passes and add a
 * `label`; pass the same `min`/`max` as the schema. Shows the value in a
 * bubble while the thumb is used, unless `showValue={false}`.
 *
 * @example
 * { id: "volume", component: props => <AutoFormSlider {...props} label="Volume" /> }
 */
export const AutoFormSlider = ({
  description,
  field,
  itemParams: _itemParams,
  label,
  labelRight,
  multiLang: _multiLang,
  otherProps: { isOptional },
  tip,
  min = 0,
  showValue = true,
  onValueCommitted,
  ...props
}: AutoFormSliderProps) => {
  const { error, formItemId, formDescriptionId, formMessageId } =
    useFormField();
  const value: number | readonly number[] =
    typeof field.value === "number" || Array.isArray(field.value)
      ? field.value
      : min;

  return (
    <AutoFormFieldFrame
      description={description}
      isOptional={isOptional}
      label={label}
      labelRight={labelRight}
      tip={tip}
    >
      <Slider
        // Base UI generates the range inputs' ids, so the label names them
        // through `aria-labelledby` instead of `htmlFor`.
        aria-describedby={
          [description && formDescriptionId, error && formMessageId]
            .filter(Boolean)
            .join(" ") || undefined
        }
        aria-invalid={!!error}
        aria-labelledby={label ? `${formItemId}-label` : undefined}
        className="py-2"
        min={min}
        name={field.name}
        onValueChange={next => {
          field.onChange(next);
        }}
        onValueCommitted={(next, details) => {
          field.onBlur();
          onValueCommitted?.(next, details);
        }}
        showValue={showValue}
        value={value}
        {...props}
      />
    </AutoFormFieldFrame>
  );
};
