import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";
import React from "react";

import { fieldGroupClassName } from "./field-styles";

/**
 * Wraps an input with addons such as icons, text or buttons into one bordered
 * control.
 */
function InputGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        fieldGroupClassName,
        "group/input-group has-[[data-slot=input-group-control]:autofill]:bg-primary/5 dark:has-[[data-slot=input-group-control]:autofill]:bg-primary/10 has-[[data-slot=input-group-control][readonly]]:bg-muted relative flex h-9 w-full items-center has-[[data-slot=input-group-control][readonly]]:shadow-none has-[>[data-align=block-end]]:h-auto has-[>[data-align=block-end]]:flex-col has-[>[data-align=block-start]]:h-auto has-[>[data-align=block-start]]:flex-col has-[>textarea]:h-auto has-[>[data-align=block-end]]:[&>input]:pt-3 has-[>[data-align=block-start]]:[&>input]:pb-3 has-[>[data-align=inline-end]]:[&>input]:pe-1.5 has-[>[data-align=inline-start]]:[&>input]:ps-1.5",
        className,
      )}
      data-slot="input-group"
      role="group"
      {...props}
    />
  );
}

const inputGroupAddonVariants = cva(
  "flex h-auto min-w-0 cursor-text items-center justify-center gap-1.5 py-1.5 text-sm text-muted-foreground select-none group-data-[disabled=true]/input-group:opacity-50 [&>kbd]:rounded-sm [&>svg:not([class*='size-'])]:size-4",
  {
    variants: {
      align: {
        "inline-start": "order-first ps-2 has-[>button]:ps-1 has-[>kbd]:ps-1.5",
        "inline-end": "order-last pe-2 has-[>button]:pe-1 has-[>kbd]:pe-1.5",
        "block-start":
          "order-first w-full justify-start px-3 pt-2 group-has-[>input]/input-group:pt-2 [.border-b]:pb-2",
        "block-end":
          "order-last w-full justify-start px-3 pb-2 group-has-[>input]/input-group:pb-2 [.border-t]:pt-2",
      },
    },
    defaultVariants: {
      align: "inline-start",
    },
  },
);

/**
 * An icon, text or button beside or above the input. `align` is `"inline-
 * start"` (default), `"inline-end"`, `"block-start"` or `"block-end"`. Clicking
 * it focuses the input, except on interactive content.
 */
function InputGroupAddon({
  className,
  align = "inline-start",
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof inputGroupAddonVariants>) {
  return (
    <div
      className={cn(inputGroupAddonVariants({ align }), className)}
      data-align={align}
      data-slot="input-group-addon"
      onClick={e => {
        if (
          e.defaultPrevented ||
          (e.target as HTMLElement).closest(
            "a[href], button, input, select, textarea, label, [role=button], [role=link], [contenteditable=true]",
          )
        ) {
          return;
        }
        e.currentTarget.parentElement
          ?.querySelector<HTMLElement>(
            "[data-slot=input-group-control], [data-slot=command-input]",
          )
          ?.focus();
      }}
      role="group"
      {...props}
    />
  );
}

export { InputGroup, InputGroupAddon };
