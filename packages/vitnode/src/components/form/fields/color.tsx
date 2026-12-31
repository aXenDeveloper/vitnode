import type React from "react";

import { ColorPicker } from "@/components/ui/color-picker";
import { FormControl } from "@/components/ui/form";

import type { ItemAutoFormComponentProps } from "../auto-form";

import { AutoFormFieldFrame } from "../common/field-frame";

/**
 * A color picker for an `AutoForm` string field. Stores a CSS color string -
 * the picker writes hex, presets write their own value, and the text box
 * accepts any readable CSS color. Spread the props `AutoForm` passes and add a
 * `label`.
 */
export const AutoFormColor = ({
  label,
  labelRight,
  description,
  tip,
  otherProps: { isOptional },
  field,
  itemParams: _itemParams,
  multiLang: _multiLang,
  ...props
}: ItemAutoFormComponentProps &
  Omit<React.ComponentProps<typeof ColorPicker>, "onChange" | "value">) => {
  return (
    <AutoFormFieldFrame
      description={description}
      isOptional={isOptional}
      label={label}
      labelRight={labelRight}
      tip={tip}
    >
      <FormControl>
        <ColorPicker
          onBlur={field.onBlur}
          onChange={field.onChange}
          value={field.value ?? ""}
          {...props}
        />
      </FormControl>
    </AutoFormFieldFrame>
  );
};
