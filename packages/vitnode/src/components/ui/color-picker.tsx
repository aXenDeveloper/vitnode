import type React from "react";

import { colorToHex } from "@vitnode/api/lib/colors";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import { ColorPickerPanel } from "./color-picker-panel";
import { PickerTrigger } from "./picker-trigger";
import { Popover, PopoverContent } from "./popover";

/**
 * A field showing the current color that opens a color popover: a
 * saturation/brightness area, a hue slider, an eyedropper (where the browser
 * has one), hex/RGB/HSL fields and the preset swatches. The picker and fields
 * call `onChange` with `#rrggbb`; presets with their `hsl(...)` value.
 * `allowRemoveColor` adds a button that clears the value to `""`. Shows
 * `placeholder`, else the translated "Pick a color", while empty.
 *
 * @example
 * const [color, setColor] = React.useState("#2275e8");
 *
 * <ColorPicker onChange={setColor} value={color} />
 */
export const ColorPicker = ({
  value = "",
  onChange,
  placeholder,
  allowRemoveColor,
  className,
  ...props
}: Omit<React.ComponentProps<"button">, "children" | "onChange" | "value"> & {
  allowRemoveColor?: boolean;
  onChange?: (value: string) => void;
  placeholder?: string;
  value?: string;
}) => {
  const t = useTranslations("core.global");
  const hex = value ? colorToHex(value) : undefined;

  return (
    <Popover>
      <PickerTrigger className={className} {...props}>
        <span
          className={cn(
            "size-5 shrink-0 rounded-full",
            value
              ? "inset-ring-foreground/10 inset-ring"
              : "border-foreground/25 border border-dashed",
          )}
          style={value ? { backgroundColor: value } : undefined}
        />
        <span
          className={cn(
            "truncate",
            !value && "text-muted-foreground",
            hex && "font-mono tabular-nums",
          )}
        >
          {hex ? hex.toUpperCase() : value || (placeholder ?? t("pick_color"))}
        </span>
      </PickerTrigger>

      <PopoverContent align="start" className="w-76 gap-3 p-3">
        <ColorPickerPanel
          allowRemoveColor={allowRemoveColor}
          onChange={onChange}
          value={value}
        />
      </PopoverContent>
    </Popover>
  );
};
