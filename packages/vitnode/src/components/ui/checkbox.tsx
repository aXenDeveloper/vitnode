import type React from "react";

import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox";
import { cn } from "cn";

import { choiceControlClassName } from "./choice-styles";

const strokeClassName =
  "ease-fluid transition-[stroke-dashoffset] duration-0 group-focus-visible/checkbox:transition-none motion-reduce:transition-none";

/**
 * A Base UI checkbox with a primary fill and a drawn check or mixed-state dash.
 * Set `indeterminate` for a partial selection. It takes precedence over `checked`.
 */
const Checkbox = ({
  className,
  ...props
}: React.ComponentProps<typeof CheckboxPrimitive.Root>) => (
  <CheckboxPrimitive.Root
    className={cn(
      choiceControlClassName,
      "group/checkbox rounded-[5px] group-data-[disabled=true]/field:opacity-50 focus-visible:transition-none motion-reduce:transition-none",
      "data-indeterminate:border-primary data-indeterminate:bg-primary data-indeterminate:text-primary-foreground data-indeterminate:shadow-none",
      className,
    )}
    data-slot="checkbox"
    {...props}
  >
    <CheckboxPrimitive.Indicator
      className="pointer-events-none grid place-content-center"
      data-slot="checkbox-indicator"
      keepMounted
    >
      <svg
        aria-hidden
        className="size-4 pointer-coarse:size-5"
        fill="none"
        stroke="currentColor"
        strokeDasharray="1"
        strokeDashoffset="1"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.8}
        viewBox="0 0 16 16"
      >
        <path
          className={cn(
            strokeClassName,
            "group-data-checked/checkbox:duration-180 group-data-checked/checkbox:[stroke-dashoffset:0]",
          )}
          d="M4 8.5 6.75 11.25 12 5"
          pathLength="1"
        />
        <path
          className={cn(
            strokeClassName,
            "group-data-indeterminate/checkbox:duration-200 group-data-indeterminate/checkbox:[stroke-dashoffset:0]",
          )}
          d="M4.5 8h7"
          pathLength="1"
        />
      </svg>
    </CheckboxPrimitive.Indicator>
  </CheckboxPrimitive.Root>
);

export { Checkbox };
