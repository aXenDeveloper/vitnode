import type React from "react";

import { CaretDownIcon, XIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";

import { fieldControlClassName } from "./field-styles";
import { PopoverTrigger } from "./popover";

/** A field that opens a picker. The arrow follows the popover's own state. */
export const PickerTrigger = ({
  children,
  className,
  ...props
}: React.ComponentProps<"button">) => (
  <PopoverTrigger
    className={cn(
      fieldControlClassName,
      "group/picker data-popup-open:border-input flex h-10 w-full cursor-pointer items-center gap-2 ps-3 pe-2.5 text-start text-sm whitespace-nowrap select-none pointer-coarse:text-base",
      className,
    )}
    type="button"
    {...props}
  >
    {children}
    <CaretDownIcon
      aria-hidden
      className="text-muted-foreground ease-fluid pointer-events-none ms-auto size-3.5 shrink-0 motion-safe:transition-transform motion-safe:duration-150 motion-safe:group-data-popup-open/picker:rotate-180"
    />
  </PopoverTrigger>
);

/** A sibling of the trigger so clearing never opens the panel. */
export const PickerClear = ({
  label,
  onClear,
}: {
  label: string;
  onClear: () => void;
}) => (
  <button
    aria-label={label}
    className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-ring active:bg-muted absolute inset-y-0 end-8 my-auto flex size-6 cursor-pointer items-center justify-center rounded-sm after:absolute after:-inset-2 focus-visible:outline-2 focus-visible:-outline-offset-2 pointer-coarse:after:-inset-2.5"
    onClick={onClear}
    type="button"
  >
    <XIcon aria-hidden className="size-3.5" />
  </button>
);
