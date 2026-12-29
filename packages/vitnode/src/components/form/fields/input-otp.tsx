import React from "react";

import type { ItemAutoFormComponentProps } from "../auto-form";

import { FormControl } from "../../ui/form";
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSeparator,
  InputOTPSlot,
} from "../../ui/input-otp";
import { AutoFormFieldFrame } from "../common/field-frame";

const DEFAULT_CODE_LENGTH = 6;

const splitIntoHalves = (length: number) =>
  length >= 6 && length % 2 === 0 ? [length / 2, length / 2] : [length];

type AutoFormInputOTPProps = ItemAutoFormComponentProps &
  Omit<
    React.ComponentProps<typeof InputOTP>,
    "children" | "maxLength" | "onChange" | "render" | "value"
  > & {
    /**
     * Slot counts per group, separated visually, e.g. `[3, 3]`. Defaults to
     * two equal halves for an even length of 6 or more, else one group.
     */
    groups?: number[];
    /** Number of slots. Defaults to the schema's max length, else 6. */
    maxLength?: number;
    /** Called after the form value changes. */
    onChange?: (value: string) => void;
  };

/**
 * A one-time-code input for an `AutoForm` string field: one box per
 * character. `pattern` defaults to the schema's regex. Spread the props
 * `AutoForm` passes and add a `label`.
 */
export const AutoFormInputOTP = ({
  label,
  labelRight,
  description,
  tip,
  otherProps,
  field,
  groups,
  maxLength,
  pattern,
  onChange,
  itemParams: _itemParams,
  multiLang: _multiLang,
  children: _children,
  ...props
}: AutoFormInputOTPProps) => {
  const length = maxLength ?? otherProps.maxLength ?? DEFAULT_CODE_LENGTH;
  const slotGroups = groups ?? splitIntoHalves(length);
  const groupStarts = slotGroups.map((_, groupIndex) =>
    slotGroups.slice(0, groupIndex).reduce((sum, size) => sum + size, 0),
  );

  return (
    <AutoFormFieldFrame
      description={description}
      isOptional={otherProps.isOptional}
      label={label}
      labelRight={labelRight}
      tip={tip}
    >
      <FormControl>
        <InputOTP
          disabled={field.disabled}
          maxLength={length}
          name={field.name}
          onBlur={field.onBlur}
          onChange={value => {
            field.onChange(value);
            onChange?.(value);
          }}
          pattern={pattern ?? otherProps.pattern}
          value={field.value ?? ""}
          {...props}
        >
          {slotGroups.map((size, groupIndex) => (
            <React.Fragment key={groupStarts[groupIndex]}>
              {groupIndex > 0 && <InputOTPSeparator />}
              <InputOTPGroup>
                {Array.from({ length: size }, (_, slot) => {
                  const index = groupStarts[groupIndex] + slot;

                  return <InputOTPSlot index={index} key={index} />;
                })}
              </InputOTPGroup>
            </React.Fragment>
          ))}
        </InputOTP>
      </FormControl>
    </AutoFormFieldFrame>
  );
};
