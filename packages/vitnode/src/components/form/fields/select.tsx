import type React from "react";

import { useTranslations } from "use-intl";

import { FormControl, FormMessage } from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import type { ItemAutoFormComponentProps } from "../auto-form";

import { AutoFormDesc } from "../common/desc";
import { AutoFormLabel } from "../common/label";

/**
 * A dropdown for an `AutoForm` enum field: the options are the schema's
 * `z.enum()` values. Spread the props `AutoForm` passes and add a `label`.
 */
export const AutoFormSelect = ({
  label,
  field,
  // oxlint-disable-next-line no-unused-vars
  itemParams,
  // Only the language-aware inputs implement this - dropped here so it never
  // lands on the DOM element the rest props spread into.
  // oxlint-disable-next-line no-unused-vars
  multiLang,
  description,
  otherProps: { enum: enumValues = [], isOptional },
  placeholder,
  labelRight,
  labels = [],
  tip,
  ...props
}: ItemAutoFormComponentProps &
  Omit<React.ComponentProps<typeof Select>, "value"> & {
    /** Display labels for the enum values; a value without one shows as is. */
    labels?: { label: string; value: string }[];
    placeholder?: string;
  }) => {
  const t = useTranslations("core.global");
  const values: { label: string; value: string }[] = enumValues.map(value => {
    const label = labels.find(l => l.value === value)?.label;

    return {
      value,
      label: label ?? value,
    };
  });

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

      <Select
        items={values}
        value={field.value ?? null}
        {...props}
        onValueChange={(value, eventDetails) => {
          field.onChange(value);
          props.onValueChange?.(value, eventDetails);
        }}
      >
        {/* On the trigger, not the root: the root renders no element, so its
            id, aria-invalid and aria-describedby would go nowhere. */}
        <FormControl>
          <SelectTrigger onBlur={field.onBlur}>
            <SelectValue placeholder={placeholder ?? t("select_option")} />
          </SelectTrigger>
        </FormControl>

        <SelectContent>
          {values.map(({ value, label }) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {!!description && <AutoFormDesc>{description}</AutoFormDesc>}
      <FormMessage />
    </>
  );
};
