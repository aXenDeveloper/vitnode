import { cn } from "cn";
import React from "react";

/** A styled `label` element; associate it with its control via `htmlFor`. */
function Label({ className, ...props }: React.ComponentProps<"label">) {
  return (
    <label
      className={cn(
        "flex min-w-0 items-center gap-1.5 text-sm leading-snug font-medium wrap-anywhere group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50 peer-data-disabled:cursor-not-allowed peer-data-disabled:opacity-50",
        className,
      )}
      data-slot="label"
      {...props}
    />
  );
}

export { Label };
