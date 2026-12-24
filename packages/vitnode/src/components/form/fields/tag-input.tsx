import { FormControl, FormMessage } from "@/components/ui/form";
import { TagInput, type TagInputProps } from "@/components/ui/tag-input";

import type { ItemAutoFormComponentProps } from "../auto-form";

import { AutoFormDesc } from "../common/desc";
import { AutoFormLabel } from "../common/label";

type AutoFormTagInputProps = ItemAutoFormComponentProps &
  Omit<
    TagInputProps,
    | "defaultValue"
    | "error"
    | "hint"
    | "id"
    | "label"
    | "name"
    | "onBlur"
    | "onChange"
    | "optional"
    | "value"
  >;

/**
 * Edits a string array in AutoForm. The chip limit defaults to the Zod
 * array's maximum. Pass `validate` to check a candidate before adding it.
 *
 * @example
 * <AutoFormTagInput {...props} label="Topics" />
 */
export const AutoFormTagInput = ({
  children: _children,
  description,
  field,
  itemParams: _itemParams,
  label,
  labelRight,
  multiLang: _multiLang,
  otherProps,
  tip,
  ...props
}: AutoFormTagInputProps) => (
  <>
    {!!label && (
      <AutoFormLabel
        isOptional={otherProps.isOptional}
        labelRight={labelRight}
        tip={tip}
      >
        {label}
      </AutoFormLabel>
    )}
    <FormControl>
      <TagInput
        disabled={field.disabled}
        max={otherProps.maxItems}
        name={field.name}
        onBlur={field.onBlur}
        onChange={field.onChange}
        value={Array.isArray(field.value) ? field.value : []}
        {...props}
      />
    </FormControl>
    {!!description && <AutoFormDesc>{description}</AutoFormDesc>}
    <FormMessage />
  </>
);
