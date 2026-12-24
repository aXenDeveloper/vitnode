import type React from "react";

import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { cn } from "cn";

import { choiceHitAreaClassName } from "./choice-styles";

/**
 * A Base UI switch for an immediate setting. The thumb stretches toward the
 * other end on press and moves instantly when reduced motion is enabled.
 */
const Switch = ({
  className,
  size = "default",
  ...props
}: React.ComponentProps<typeof SwitchPrimitive.Root> & {
  /** Track size, 32×20 by default or 26×16 for compact rows. Both grow on touch screens. */
  size?: "default" | "sm";
}) => {
  return (
    <SwitchPrimitive.Root
      className={cn(
        "peer group/switch bg-input text-primary-foreground relative inline-flex shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-[background-color,box-shadow] duration-150 ease-out focus-visible:transition-none motion-reduce:transition-none",
        choiceHitAreaClassName,
        "hover:not-data-disabled:data-unchecked:bg-muted-foreground/50 data-checked:bg-primary hover:not-data-disabled:data-checked:bg-primary/90 focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-2",
        "aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:ring-2 data-disabled:cursor-not-allowed data-disabled:opacity-50",
        size === "sm"
          ? "h-4 w-6.5 pointer-coarse:h-5 pointer-coarse:w-8"
          : "h-5 w-8 pointer-coarse:h-6 pointer-coarse:w-10",
        className,
      )}
      data-size={size}
      data-slot="switch"
      {...props}
    >
      <SwitchPrimitive.Thumb
        className={cn(
          "pointer-events-none block aspect-square h-full rounded-full bg-current shadow-xs shadow-black/20 transition-[translate,transform-origin,scale] duration-[200ms,200ms,150ms] ease-in-out group-focus-visible/switch:transition-none motion-reduce:transition-none",
          // Move the stretch anchor with the thumb so it never jumps on release.
          "origin-left group-focus-visible/switch:scale-x-100! data-checked:origin-right motion-safe:group-active/switch:not-data-disabled:scale-x-115 rtl:origin-right rtl:data-checked:origin-left",
          size === "sm"
            ? "data-checked:translate-x-2.5 rtl:data-checked:-translate-x-2.5 pointer-coarse:data-checked:translate-x-3 pointer-coarse:rtl:data-checked:-translate-x-3"
            : "data-checked:translate-x-3 rtl:data-checked:-translate-x-3 pointer-coarse:data-checked:translate-x-4 pointer-coarse:rtl:data-checked:-translate-x-4",
        )}
        data-slot="switch-thumb"
      />
    </SwitchPrimitive.Root>
  );
};

export { Switch };
