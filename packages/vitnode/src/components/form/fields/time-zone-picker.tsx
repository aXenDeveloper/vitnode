import { FormControl } from "@/components/ui/form";
import { TimeZonePicker } from "@/components/ui/time-zone-picker";

import type { ItemAutoFormComponentProps } from "../auto-form";

import { AutoFormFieldFrame } from "../common/field-frame";

/** Bind a zone enum to the picker, keeping the form's allowed values. */
export const AutoFormTimeZonePicker = ({
  autoLabel,
  description,
  field,
  label,
  labelRight,
  otherProps,
  tip,
}: ItemAutoFormComponentProps & { autoLabel?: string }) => (
  <AutoFormFieldFrame
    description={description}
    isOptional={otherProps.isOptional}
    label={label}
    labelRight={labelRight}
    tip={tip}
  >
    <FormControl>
      <TimeZonePicker
        aria-required={!otherProps.isOptional}
        autoLabel={autoLabel}
        disabled={field.disabled}
        name={field.name}
        onBlur={field.onBlur}
        onChange={zone => field.onChange(zone)}
        value={typeof field.value === "string" ? field.value : ""}
        zones={otherProps.enum}
      />
    </FormControl>
  </AutoFormFieldFrame>
);
