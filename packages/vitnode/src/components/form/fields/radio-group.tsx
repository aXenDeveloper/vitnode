import React from "react";

import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field";
import { FormControl, FormMessage } from "@/components/ui/form";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

import type { ItemAutoFormComponentProps } from "../auto-form";

import { AutoFormDesc } from "../common/desc";
import { AutoFormLabel } from "../common/label";
import { AutoFormTip } from "../common/tip";

interface ItemAutoFormRadioGroupLabelsProps {
  description?: string;
  disabled?: boolean;
  label: string;
  /** Extra help about this option, behind a ? button beside its label. Translate it before passing it. */
  tip?: React.ReactNode;
  value: string;
}

/** Radio buttons for an `AutoForm` enum field, one per enum value. Spread the props `AutoForm` passes and add a `label`. */
export const AutoFormRadioGroup = ({
  label,
  labelRight,
  field,
  itemParams: _itemParams,
  multiLang: _multiLang,
  description,
  otherProps: { enum: enumValues = [], isOptional },
  labels = [],
  tip,
  variant = "default",
  ...props
}: ItemAutoFormComponentProps &
  Omit<React.ComponentProps<typeof RadioGroup>, "value"> & {
    /** Labels, descriptions, tips and disabled flags for the enum values. */
    labels?: ItemAutoFormRadioGroupLabelsProps[];
    /** `blocks` renders each option as a selectable card. Defaults to `default`. */
    variant?: "blocks" | "default";
  }) => {
  const groupId = React.useId();
  const values: ItemAutoFormRadioGroupLabelsProps[] = enumValues.map(value => {
    const item = labels.find(l => l.value === value);

    return {
      value,
      label: item?.label ?? value,
      description: item?.description,
      disabled: item?.disabled,
      tip: item?.tip,
    };
  });

  return (
    <>
      {!!label && (
        <AutoFormLabel
          id={`${groupId}-label`}
          isOptional={isOptional}
          labelRight={labelRight}
          tip={tip}
        >
          {label}
        </AutoFormLabel>
      )}
      {!!description && <AutoFormDesc>{description}</AutoFormDesc>}

      <FormControl>
        <RadioGroup
          aria-labelledby={label ? `${groupId}-label` : undefined}
          disabled={props.disabled}
          value={field.value ?? null}
          {...props}
          onValueChange={(value, eventDetails) => {
            field.onChange(value);
            props.onValueChange?.(value, eventDetails);
          }}
        >
          {values.map(({ value, label, description, disabled, tip }) =>
            variant === "default" ? (
              <Field
                data-disabled={disabled}
                key={`${groupId}-${value}`}
                orientation="horizontal"
              >
                <FormControl>
                  <RadioGroupItem
                    aria-labelledby={`${groupId}-${value}-label`}
                    disabled={disabled}
                    id={`${groupId}-${value}`}
                    value={value}
                  />
                </FormControl>
                <FieldContent>
                  <span className="flex items-center gap-1">
                    <FieldLabel
                      htmlFor={`${groupId}-${value}`}
                      id={`${groupId}-${value}-label`}
                    >
                      {label}
                    </FieldLabel>
                    <AutoFormTip labelId={`${groupId}-${value}-label`}>
                      {tip}
                    </AutoFormTip>
                  </span>
                  {description && (
                    <FieldDescription>{description}</FieldDescription>
                  )}
                </FieldContent>
              </Field>
            ) : (
              <FieldLabel
                htmlFor={`${groupId}-${value}`}
                key={`${groupId}-${value}`}
              >
                <Field data-disabled={disabled} orientation="horizontal">
                  <FieldContent>
                    <FieldTitle id={`${groupId}-${value}-label`}>
                      {label}
                    </FieldTitle>
                    {description && (
                      <FieldDescription>{description}</FieldDescription>
                    )}
                  </FieldContent>
                  {/* The tip sits beside the radio, on the label's first line. */}
                  <div className="flex shrink-0 items-center gap-1.5 self-start">
                    <AutoFormTip labelId={`${groupId}-${value}-label`}>
                      {tip}
                    </AutoFormTip>
                    <FormControl>
                      <RadioGroupItem
                        aria-labelledby={`${groupId}-${value}-label`}
                        disabled={disabled}
                        id={`${groupId}-${value}`}
                        value={value}
                      />
                    </FormControl>
                  </div>
                </Field>
              </FieldLabel>
            ),
          )}
        </RadioGroup>
      </FormControl>

      <FormMessage />
    </>
  );
};
