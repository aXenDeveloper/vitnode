import { Input as InputPrimitive } from "@base-ui/react/input";
import { cn } from "cn";
import React from "react";

import { inputTextClassName, textFieldControlClassName } from "./field-styles";

/** A Base UI text input with VitNode styling. */
function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      className={cn(
        textFieldControlClassName,
        inputTextClassName,
        "[&[readonly]]:bg-muted [&[readonly]]:shadow-none",
        className,
      )}
      data-slot="input"
      type={type}
      {...props}
    />
  );
}

export { Input };
