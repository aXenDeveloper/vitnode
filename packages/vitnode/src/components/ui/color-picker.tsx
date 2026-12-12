import type React from "react";

import { colorToHex } from "@vitnode/api/lib/colors";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import { ColorPickerPanel } from "./color-picker-panel";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

/**
 * A pill button showing the current color that opens a color popover: a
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
      <PopoverTrigger
        render={
          <button
            className={cn(
              "border-input bg-card hover:bg-muted aria-expanded:bg-muted dark:bg-input/30 dark:hover:bg-input/50 focus-visible:border-ring focus-visible:ring-ring/50 flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-full border ps-1.5 pe-4 text-sm shadow-xs transition-[color,background-color,box-shadow] duration-150 outline-none focus-visible:ring-3 disabled:pointer-events-none disabled:opacity-50",
              className,
            )}
            type="button"
            {...props}
          />
        }
      >
        <span
          className={cn(
            "size-6 shrink-0 rounded-full",
            value
              ? "shadow-[inset_0_0_0_1px_rgb(0_0_0/0.1)]"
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
      </PopoverTrigger>

      <PopoverContent align="start" className="w-72 gap-3 rounded-2xl p-3">
        <ColorPickerPanel
          allowRemoveColor={allowRemoveColor}
          onChange={onChange}
          value={value}
        />
      </PopoverContent>
    </Popover>
  );
};
