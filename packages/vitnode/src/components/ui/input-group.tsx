import { Input as InputPrimitive } from "@base-ui/react/input";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";
import React from "react";

import { Button } from "@/components/ui/button";

import { inputTextClassName } from "./field-styles";
import { type Textarea, TextareaControl } from "./textarea";

export { InputGroup, InputGroupAddon } from "./input-group-layout";

const inputGroupButtonVariants = cva(
  "flex items-center gap-1.5 text-sm shadow-none focus-visible:-outline-offset-2",
  {
    variants: {
      size: {
        xs: "h-6 gap-1 rounded-sm px-1.5 [&>svg:not([class*='size-'])]:size-3.5",
        sm: "h-7 gap-1 rounded-sm px-2",
        "icon-xs": "size-6 rounded-sm p-0 has-[>svg]:p-0",
        "icon-sm": "size-8 rounded-sm p-0 has-[>svg]:p-0",
      },
    },
    defaultVariants: {
      size: "xs",
    },
  },
);

/**
 * A compact {@link Button} inside an {@link InputGroup}. `variant` defaults to
 * `"ghost"` and `type` to `"button"`, so it never submits the form by
 * accident. `size` is `xs` (default), `sm`, `icon-xs` or `icon-sm`.
 */
function InputGroupButton({
  className,
  type = "button",
  variant = "ghost",
  size = "xs",
  ...props
}: Omit<React.ComponentProps<typeof Button>, "size" | "type"> &
  VariantProps<typeof inputGroupButtonVariants> & {
    type?: "button" | "reset" | "submit";
  }) {
  return (
    <Button
      className={cn(inputGroupButtonVariants({ size }), className)}
      data-size={size}
      type={type}
      variant={variant}
      {...props}
    />
  );
}

/** Static text inside the group, such as a unit or prefix. */
function InputGroupText({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      className={cn(
        "text-muted-foreground flex min-w-0 items-center gap-1.5 truncate text-sm [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    />
  );
}

/** A Base UI input whose parent group owns the surface and focus outline. */
function InputGroupInput({
  className,
  ...props
}: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      className={cn(
        inputTextClassName,
        "flex-1 border-0 bg-transparent outline-none autofill:bg-clip-text [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden",
        className,
      )}
      data-slot="input-group-control"
      {...props}
    />
  );
}

/** A flush textarea with the same row limits and expand button as {@link Textarea}. */
const InputGroupTextarea = (props: React.ComponentProps<typeof Textarea>) => (
  <TextareaControl {...props} grouped />
);

export {
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
  InputGroupTextarea,
};
