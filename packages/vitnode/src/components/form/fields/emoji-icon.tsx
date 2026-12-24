import type React from "react";

import {
  parseEmojiIcon,
  serializeEmojiIcon,
} from "@vitnode/api/lib/emoji-icon";

import { EmojiIconPicker } from "@/components/ui/emoji-icon-picker";
import { FormControl } from "@/components/ui/form";

import type { ItemAutoFormComponentProps } from "../auto-form";

import { AutoFormFieldFrame } from "../common/field-frame";

/**
 * An emoji or Phosphor icon picker for an `AutoForm` string field. Stores
 * `emoji:<emoji>` or `icon:<phosphor-name>`, or `""` when cleared. Spread the
 * props `AutoForm` passes and add a `label`.
 */
export const AutoFormEmojiIcon = ({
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
  Omit<React.ComponentProps<typeof EmojiIconPicker>, "onChange" | "value">) => {
  return (
    <AutoFormFieldFrame
      description={description}
      isOptional={isOptional}
      label={label}
      labelRight={labelRight}
      tip={tip}
    >
      <FormControl>
        <EmojiIconPicker
          onBlur={field.onBlur}
          onChange={value => field.onChange(serializeEmojiIcon(value))}
          value={parseEmojiIcon(
            typeof field.value === "string" ? field.value : undefined,
          )}
          {...props}
        />
      </FormControl>
    </AutoFormFieldFrame>
  );
};
