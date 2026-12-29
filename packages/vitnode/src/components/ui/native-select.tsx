import { CaretDownIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";

import { fieldControlClassName } from "./field-styles";

type NativeSelectProps = Omit<React.ComponentProps<"select">, "size"> & {
  size?: "default" | "sm";
};

function NativeSelect({
  className,
  size = "default",
  ...props
}: NativeSelectProps) {
  return (
    <div
      className={cn("group/native-select relative w-fit max-w-full", className)}
      data-size={size}
      data-slot="native-select-wrapper"
    >
      <select
        className={cn(
          fieldControlClassName,
          "h-10 w-full appearance-none py-1 ps-3 pe-9 text-base select-none disabled:pointer-events-none data-[size=sm]:h-8 pointer-coarse:h-11 pointer-coarse:data-[size=sm]:h-11 pointer-fine:text-sm",
        )}
        data-size={size}
        data-slot="native-select"
        {...props}
      />
      <CaretDownIcon
        aria-hidden="true"
        className="text-muted-foreground pointer-events-none absolute end-3 top-1/2 size-3.5 -translate-y-1/2 select-none group-has-disabled/native-select:opacity-60"
        data-slot="native-select-icon"
      />
    </div>
  );
}

function NativeSelectOption({
  className,
  ...props
}: React.ComponentProps<"option">) {
  return (
    <option
      className={cn("bg-[Canvas] text-[CanvasText]", className)}
      data-slot="native-select-option"
      {...props}
    />
  );
}

function NativeSelectOptGroup({
  className,
  ...props
}: React.ComponentProps<"optgroup">) {
  return (
    <optgroup
      className={cn("bg-[Canvas] text-[CanvasText]", className)}
      data-slot="native-select-optgroup"
      {...props}
    />
  );
}

export { NativeSelect, NativeSelectOptGroup, NativeSelectOption };
