import type { Button as ButtonPrimitive } from "@base-ui/react/button";
import type React from "react";

import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

import { ClientButton } from "./button-client";
import { FEEDBACK_TONE_TEXT } from "./feedback-tone";

const coarsePointerHitArea =
  "relative pointer-coarse:after:absolute pointer-coarse:after:top-1/2 pointer-coarse:after:left-1/2 pointer-coarse:after:size-11 pointer-coarse:after:-translate-1/2";

// Text buttons only grow vertically, to 44px, so neighbours in a row (button
// groups, toolbars) never overlap. The insets count from inside the 1px border.
const coarsePointerHitHeight = (inset: string) =>
  `relative pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 ${inset}`;

// Button icons draw only the glyph: the Duotone back layer of icons like Plus
// and X is a square that reads as a box inside the button.
const buttonVariantClasses = cva(
  "[&_svg_path[opacity]]:hidden group/button ease-fluid inline-flex shrink-0 items-center justify-center rounded-md border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-[color,background-color,border-color,scale,filter] duration-150 select-none focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 motion-safe:active:not-aria-disabled:not-aria-[haspopup]:not-in-data-[slot=button-group]:scale-97 disabled:pointer-events-none disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 cursor-pointer",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground border-primary bg-linear-to-b from-white/10 to-black/5 shadow-raised hover:brightness-95 active:shadow-none",
        outline:
          "border-border bg-card text-card-foreground shadow-xs hover:border-input hover:bg-muted aria-expanded:border-input aria-expanded:bg-muted active:shadow-none dark:border-input dark:bg-input/30 dark:hover:bg-input/50 dark:aria-expanded:bg-input/50",
        secondary:
          "border-border bg-card text-card-foreground shadow-xs hover:bg-muted aria-expanded:bg-muted active:shadow-none",
        ghost:
          "text-muted-foreground hover:bg-foreground/5 hover:text-foreground aria-expanded:bg-foreground/5 aria-expanded:text-foreground",
        destructive:
          "bg-destructive-soft text-destructive hover:bg-destructive/15 dark:hover:bg-destructive/25",
        success: [
          FEEDBACK_TONE_TEXT.success,
          "bg-success-soft hover:bg-success/15 dark:hover:bg-success/25",
        ],
        warning:
          "bg-warn-soft text-warn hover:bg-warn/15 dark:hover:bg-warn/25",
        link: "text-foreground decoration-primary underline underline-offset-4 hover:decoration-2",
      },
      size: {
        default: cn(
          "h-10 gap-2 px-4 has-data-[icon=inline-end]:pe-3.5 has-data-[icon=inline-start]:ps-3.5",
          coarsePointerHitHeight("pointer-coarse:after:-inset-y-0.75"),
        ),
        xs: cn(
          "h-6 gap-1 rounded-[min(var(--radius-md),8px)] px-2 text-xs in-data-[slot=button-group]:rounded-md has-data-[icon=inline-end]:pe-1.5 has-data-[icon=inline-start]:ps-1.5 [&_svg:not([class*='size-'])]:size-3",
          coarsePointerHitHeight("pointer-coarse:after:-inset-y-2.75"),
        ),
        sm: cn(
          "h-8 gap-1.5 rounded-[min(var(--radius-md),10px)] px-3 in-data-[slot=button-group]:rounded-md has-data-[icon=inline-end]:pe-2.5 has-data-[icon=inline-start]:ps-2.5 [&_svg:not([class*='size-'])]:size-3.5",
          coarsePointerHitHeight("pointer-coarse:after:-inset-y-1.75"),
        ),
        lg: "h-12 gap-2 px-5 has-data-[icon=inline-end]:pe-4 has-data-[icon=inline-start]:ps-4",
        icon: cn("size-10", coarsePointerHitArea),
        "icon-xs": cn(
          "size-6 rounded-[min(var(--radius-md),8px)] in-data-[slot=button-group]:rounded-md [&_svg:not([class*='size-'])]:size-3",
          coarsePointerHitArea,
        ),
        "icon-sm": cn(
          "size-8 rounded-[min(var(--radius-md),10px)] in-data-[slot=button-group]:rounded-md [&_svg:not([class*='size-'])]:size-3.5",
          coarsePointerHitArea,
        ),
        "icon-lg": "size-12",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

/**
 * The button class names per `variant` and `size`, for styling another element
 * (such as a link) as a button. The result is already merged, so a variant's
 * classes replace the base ones they conflict with (an `outline` link keeps
 * its border).
 */
const buttonVariants = (
  ...args: Parameters<typeof buttonVariantClasses>
): string => cn(buttonVariantClasses(...args));

/**
 * Props of {@link Button}. The icon sizes require an `aria-label`, since the
 * button has no visible text.
 */
type ButtonProps = Omit<ButtonPrimitive.Props, "className"> &
  VariantProps<typeof buttonVariantClasses> &
  (
    | { "aria-label": string; size: "icon" | "icon-lg" | "icon-sm" | "icon-xs" }
    | { "aria-label"?: string; size?: "default" | "lg" | "sm" | "xs" }
  ) & {
    className?: string;
    disabledTooltip?: React.ReactNode;
    isLoading?: boolean;
  };

/**
 * A Base UI button. `variant` is `default`, `outline`, `secondary`, `ghost`,
 * `destructive`, `success`, `warning` or `link`; `size` is `default`, `xs`,
 * `sm`, `lg` or an icon size (`icon`, `icon-xs`, `icon-sm`, `icon-lg`), both
 * defaulting to `"default"`. `isLoading` disables it and announces loading
 * immediately. Only longer waits show a spinner. `disabledTooltip` explains
 * why a disabled button is disabled and keeps it focusable. Every size gets
 * a 44px touch target on coarse pointers (text sizes grow only vertically).
 */
function Button(props: ButtonProps) {
  return <ClientButton {...props} />;
}

export { Button, type ButtonProps, buttonVariants };
