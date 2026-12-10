import type { ItemAutoFormComponentProps } from "../auto-form";

import { Cascader } from "../../ui/cascader";
import { FormControl, FormMessage } from "../../ui/form";
import { AutoFormDesc } from "../common/desc";
import { AutoFormLabel } from "../common/label";

type CascaderProps = React.ComponentProps<typeof Cascader>;

/**
 * A nested picker for an `AutoForm` string field: people drill through
 * `options` one level at a time and pick a leaf (an option without children),
 * or any option with `selectableBranches`. Options may carry an `icon`, a
 * `color` that tints their row and a `description`. Stores the picked option's
 * `value`, or `undefined` when cleared; `showClear` defaults to whether the
 * field is optional. Spread the props `AutoForm` passes and add a `label` and
 * `options`.
 */
export const AutoFormCascader = ({
  label,
  labelRight,
  description,
  tip,
  otherProps: { isOptional },
  field,
  options,
  onValueChange,
  showClear,
  // oxlint-disable-next-line no-unused-vars
  itemParams,
  // oxlint-disable-next-line no-unused-vars
  multiLang,
  // oxlint-disable-next-line no-unused-vars
  children,
  ...props
}: ItemAutoFormComponentProps &
  Omit<CascaderProps, "defaultValue" | "value">) => (
  <>
    {!!label && (
      <AutoFormLabel isOptional={isOptional} labelRight={labelRight} tip={tip}>
        {label}
      </AutoFormLabel>
    )}

    <FormControl>
      <Cascader
        onValueChange={(value, path) => {
          field.onChange(value ?? undefined);
          field.onBlur();
          onValueChange?.(value, path);
        }}
        options={options}
        showClear={showClear ?? isOptional}
        value={field.value ?? null}
        {...props}
      />
    </FormControl>

    {!!description && <AutoFormDesc>{description}</AutoFormDesc>}
    <FormMessage />
  </>
);
