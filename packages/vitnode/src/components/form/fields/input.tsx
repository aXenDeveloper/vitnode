import { getMultiLangConstraints } from "@vitnode/api/lib/helpers/multi-lang";

import { InputGroup, InputGroupInput } from "@/components/ui/input-group";

import type { ItemAutoFormComponentProps } from "../auto-form";

import { FormControl, FormMessage } from "../../ui/form";
import { Input } from "../../ui/input";
import { AutoFormDesc } from "../common/desc";
import { AutoFormLabel } from "../common/label";
import { useTypedBeforeHydration } from "../common/typed-before-hydration";
import {
  type MultiLangFieldProps,
  MultiLangLabel,
  useMultiLangField,
} from "./multi-lang";

type AutoFormInputProps = Omit<ItemAutoFormComponentProps, "children"> &
  Omit<React.ComponentProps<typeof Input>, "children" | "value"> & {
    /**
     * Addons rendered inside an input group, such as an `InputGroupAddon`.
     * A function receives the language being edited: the selected one with
     * `multiLang`, otherwise `undefined`.
     */
    children?: ((language?: string) => React.ReactNode) | React.ReactNode;
    multiLang?: boolean;
  };

const MultiLangInput = ({
  label,
  labelRight,
  description,
  tip,
  isOptional,
  field,
  itemParams,
  pattern,
  type,
  children,
  ...props
}: MultiLangFieldProps &
  Omit<AutoFormInputProps, "field" | "multiLang" | "otherProps"> & {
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
  const addons = typeof children === "function" ? children(selected) : children;
  const inputProps = {
    ...field,
    ...props,
    maxLength,
    minLength,
    onBlur: (e: React.FocusEvent<HTMLInputElement>) => {
      field.onBlur();
      props.onBlur?.(e);
    },
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      setValue(e.target.value);
      props.onChange?.(e);
    },
    pattern,
    type: type ?? "text",
    value: currentValue,
  };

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

      {addons ? (
        <InputGroup>
          <FormControl>
            <InputGroupInput {...inputProps} />
          </FormControl>
          {addons}
        </InputGroup>
      ) : (
        <FormControl>
          <Input {...inputProps} />
        </FormControl>
      )}

      {!!description && <AutoFormDesc>{description}</AutoFormDesc>}
      <FormMessage />
    </>
  );
};

/**
 * A single-line text input for an `AutoForm` string field. Length limits and
 * `pattern` come from the schema; `type` comes from the schema (`email`
 * format) or the key name (`password`). Other input props pass through.
 * Spread the props `AutoForm` passes and add a `label`.
 *
 * With `multiLang`, edits one value per enabled language. Pass `children` to
 * render them as addons inside an input group; pass a function to make them
 * depend on the language being edited.
 */
export const AutoFormInput = ({
  label,
  labelRight,
  description,
  tip,
  otherProps,
  field,
  itemParams,
  children,
  multiLang,
  ...props
}: AutoFormInputProps) => {
  const typedRef = useTypedBeforeHydration(field);

  if (multiLang) {
    return (
      <MultiLangInput
        description={description}
        field={field}
        isOptional={otherProps.isOptional}
        itemParams={itemParams}
        label={label}
        labelRight={labelRight}
        tip={tip}
        {...props}
      >
        {children}
      </MultiLangInput>
    );
  }

  const { isOptional, maxLength, minLength, pattern, type } = otherProps;
  const addons = typeof children === "function" ? children() : children;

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

      {addons ? (
        <InputGroup>
          <FormControl>
            <InputGroupInput
              {...field}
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
              pattern={pattern}
              ref={typedRef}
              type={type ?? "text"}
              value={field.value ?? ""}
              {...props}
            />
          </FormControl>
          {addons}
        </InputGroup>
      ) : (
        <FormControl>
          <Input
            {...field}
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
            pattern={pattern}
            ref={typedRef}
            type={type ?? "text"}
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
