import type React from "react";

import { getMultiLangConstraints } from "@vitnode/api/lib/helpers/multi-lang";

import { FormControl } from "@/components/ui/form";
import { InputGroup, InputGroupTextarea } from "@/components/ui/input-group";
import { Textarea } from "@/components/ui/textarea";

import type { ItemAutoFormComponentProps } from "../auto-form";

import { AutoFormFieldFrame } from "../common/field-frame";
import {
  MultiLangFieldFrame,
  type MultiLangFieldProps,
  useMultiLangField,
} from "./multi-lang";

type AutoFormTextareaProps = ItemAutoFormComponentProps &
  Omit<React.ComponentProps<typeof Textarea>, "value"> & {
    description?: React.ReactNode;
    label?: React.ReactNode;
    multiLang?: boolean;
  };

const MultiLangTextarea = ({
  label,
  labelRight,
  description,
  tip,
  isOptional,
  field,
  itemParams,
  ...props
}: MultiLangFieldProps &
  Omit<
    AutoFormTextareaProps,
    "children" | "field" | "multiLang" | "otherProps"
  > & {
    isOptional?: boolean;
  }) => {
  const { currentValue, setValue, ...selection } = useMultiLangField(field);
  const { maxLength, minLength } = getMultiLangConstraints(itemParams);

  return (
    <MultiLangFieldFrame
      {...selection}
      description={description}
      isOptional={isOptional}
      label={label}
      labelRight={labelRight}
      tip={tip}
    >
      <FormControl>
        <Textarea
          {...props}
          maxLength={maxLength}
          minLength={minLength}
          onBlur={e => {
            field.onBlur();
            props.onBlur?.(e);
          }}
          onChange={e => {
            setValue(e.target.value);
            props.onChange?.(e);
          }}
          value={currentValue}
        />
      </FormControl>
    </MultiLangFieldFrame>
  );
};

/**
 * A multi-line text input for an `AutoForm` string field, with the schema's
 * length limits. Row limits and `expandable` work with addons and `multiLang`.
 * @example <AutoFormTextarea {...props} label="About" expandable maxRows={8} />
 */
export const AutoFormTextarea = ({
  label,
  description,
  labelRight,
  tip,
  otherProps,
  field,
  itemParams,
  children,
  multiLang,
  ...props
}: AutoFormTextareaProps) => {
  if (multiLang) {
    return (
      <MultiLangTextarea
        description={description}
        field={field}
        isOptional={otherProps.isOptional}
        itemParams={itemParams}
        label={label}
        labelRight={labelRight}
        tip={tip}
        {...props}
      />
    );
  }

  const { isOptional, maxLength, minLength } = otherProps;
  const textareaProps = {
    maxLength,
    minLength,
    value: field.value ?? "",
    ...props,
    onBlur: (e: React.FocusEvent<HTMLTextAreaElement>) => {
      field.onBlur();
      props.onBlur?.(e);
    },
    onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      field.onChange(e);
      props.onChange?.(e);
    },
  };

  return (
    <AutoFormFieldFrame
      description={description}
      isOptional={isOptional}
      label={label}
      labelRight={labelRight}
      tip={tip}
    >
      {children ? (
        <InputGroup>
          <FormControl>
            <InputGroupTextarea {...textareaProps} />
          </FormControl>
          {children}
        </InputGroup>
      ) : (
        <FormControl>
          <Textarea {...textareaProps} />
        </FormControl>
      )}
    </AutoFormFieldFrame>
  );
};
