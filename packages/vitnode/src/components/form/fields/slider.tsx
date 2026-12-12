import type React from "react";

import { FormMessage, useFormField } from "@/components/ui/form";
import { Slider } from "@/components/ui/slider";

import type { ItemAutoFormComponentProps } from "../auto-form";

import { AutoFormDesc } from "../common/desc";
import { AutoFormLabel } from "../common/label";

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
  // oxlint-disable-next-line no-unused-vars
  itemParams,
  label,
  labelRight,
  // Only the language-aware inputs implement this - dropped here so it never
  // lands on the DOM element the rest props spread into.
  // oxlint-disable-next-line no-unused-vars
  multiLang,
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

      {!!description && <AutoFormDesc>{description}</AutoFormDesc>}
      <FormMessage />
    </>
  );
};
