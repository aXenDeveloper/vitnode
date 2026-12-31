import type { ComponentProps, ReactNode } from "react";

import { Separator as SeparatorPrimitive } from "@base-ui/react/separator";
import { cn } from "cn";

interface SeparatorProps extends ComponentProps<typeof SeparatorPrimitive> {
  /** Set to false to announce a section boundary. Defaults to true. */
  decorative?: boolean;
  /** Centered between horizontal lines. Ignored for vertical separators. */
  label?: ReactNode;
}

const isShown = (content: ReactNode) =>
  content != null && typeof content !== "boolean" && content !== "";

const textOf = (content: ReactNode) =>
  typeof content === "string" || typeof content === "number"
    ? String(content)
    : undefined;

/** A horizontal divider with an optional label, or an 18px vertical line. */
export const Separator = ({
  children,
  className,
  decorative = true,
  label,
  orientation = "horizontal",
  ...props
}: SeparatorProps) => {
  const horizontal = orientation === "horizontal";
  const content = horizontal ? (label ?? children) : null;
  const labeled = isShown(content);

  return (
    <SeparatorPrimitive
      aria-label={!decorative && labeled ? textOf(content) : undefined}
      aria-orientation={decorative ? undefined : orientation}
      className={cn(
        "shrink-0",
        labeled
          ? "text-muted-foreground flex w-full min-w-0 items-center gap-3 text-xs leading-4.5 before:min-w-3 before:flex-1 before:border-t after:min-w-3 after:flex-1 after:border-t"
          : [
              "bg-border border-transparent forced-colors:border-[CanvasText]",
              horizontal
                ? "h-0 w-full border-t"
                : "inline-block h-4.5 w-0 self-center border-s align-middle",
            ],
        typeof className === "function"
          ? className({ orientation })
          : className,
      )}
      data-label={labeled ? "" : undefined}
      data-slot="separator"
      orientation={orientation}
      role={decorative ? "none" : "separator"}
      {...props}
    >
      {labeled && (
        <span
          className="max-w-4/5 min-w-0 text-center wrap-anywhere"
          data-slot="separator-label"
        >
          {content}
        </span>
      )}
    </SeparatorPrimitive>
  );
};
