import type { ItemAutoFormComponentProps } from "../auto-form";

import { Cascader, type CascaderProps } from "../../ui/cascader";
import { FormControl } from "../../ui/form";
import { AutoFormFieldFrame } from "../common/field-frame";

/** `Omit` for each kind of cascader on its own, so `multiple` still narrows. */
type FieldCascaderProps<TProps = CascaderProps> = TProps extends unknown
  ? Omit<TProps, "defaultValue" | "value">
  : never;

/**
 * A nested picker for an `AutoForm` string field: people drill through
 * `options` one level at a time and pick a leaf (an option without children),
 * or any option with `selectableBranches`. Options may carry an `icon`, a
 * `color` that tints their row and a `description`. Stores the picked option's
 * `value`, or `undefined` when cleared; with `multiple`, for a field that is a
 * string array, every picked `value`. `showClear` defaults to whether the field
 * is optional. Spread the props `AutoForm` passes and add a `label` and
 * `options`.
 */
export const AutoFormCascader = ({
  label,
  labelRight,
  description,
  tip,
  otherProps: { isOptional },
  field,
  itemParams: _itemParams,
  multiLang: _multiLang,
  children: _children,
  ...props
}: FieldCascaderProps & ItemAutoFormComponentProps) => {
  const showClear = props.showClear ?? isOptional;

  return (
    <AutoFormFieldFrame
      description={description}
      isOptional={isOptional}
      label={label}
      labelRight={labelRight}
      tip={tip}
    >
      <FormControl>
        {props.multiple ? (
          <Cascader
            {...props}
            multiple
            onValueChange={(values, options) => {
              field.onChange(values);
              field.onBlur();
              props.onValueChange?.(values, options);
            }}
            showClear={showClear}
            value={Array.isArray(field.value) ? (field.value as string[]) : []}
          />
        ) : (
          <Cascader
            {...props}
            onValueChange={(value, path) => {
              field.onChange(value ?? undefined);
              field.onBlur();
              props.onValueChange?.(value, path);
            }}
            showClear={showClear}
            value={field.value ?? null}
          />
        )}
      </FormControl>
    </AutoFormFieldFrame>
  );
};
