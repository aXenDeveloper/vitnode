import type React from "react";

import { getMultiLangConstraints } from "@vitnode/api/lib/helpers/multi-lang";

import { FormControl, FormMessage } from "@/components/ui/form";
import { InputGroup, InputGroupTextarea } from "@/components/ui/input-group";
import { Textarea } from "@/components/ui/textarea";

import type { ItemAutoFormComponentProps } from "../auto-form";

import { AutoFormDesc } from "../common/desc";
import { AutoFormLabel } from "../common/label";
import {
  type MultiLangFieldProps,
  MultiLangLabel,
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
  const {
    canSelect,
    languages,
    selected,
    setSelected,
    currentValue,
    setValue,
  } = useMultiLangField(field);
  const { maxLength, minLength } = getMultiLangConstraints(itemParams);

  return (
    <>
      <MultiLangLabel
        canSelect={canSelect}
        isOptional={isOptional}
        label={label}
        labelRight={labelRight}
        languages={languages}
        onSelect={setSelected}
        selected={selected}
        tip={tip}
      />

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

      {!!description && <AutoFormDesc>{description}</AutoFormDesc>}
      <FormMessage />
    </>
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

      {children ? (
        <InputGroup>
          <FormControl>
            <InputGroupTextarea
              maxLength={maxLength}
              minLength={minLength}
              onBlur={e => {
                field.onBlur();
                props.onBlur?.(e);
              }}
              onChange={e => {
                field.onChange(e);
                props.onChange?.(e);
              }}
              value={field.value ?? ""}
              {...props}
            />
          </FormControl>
          {children}
        </InputGroup>
      ) : (
        <FormControl>
          <Textarea
            maxLength={maxLength}
            minLength={minLength}
            onBlur={e => {
              field.onBlur();
              props.onBlur?.(e);
            }}
            onChange={e => {
              field.onChange(e);
              props.onChange?.(e);
            }}
            value={field.value ?? ""}
            {...props}
          />
        </FormControl>
      )}

      {!!description && <AutoFormDesc>{description}</AutoFormDesc>}
      <FormMessage />
    </>
  );
};
