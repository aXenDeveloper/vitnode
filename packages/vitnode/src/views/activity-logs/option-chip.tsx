import type React from "react";

import { CheckIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";

export const OptionChip = ({
  children,
  isSelected,
  onSelect,
}: {
  children: React.ReactNode;
  isSelected: boolean;
  onSelect: () => void;
}) => (
  <button
    aria-pressed={isSelected}
    className={cn(
      "focus-visible:ring-ring/50 flex min-h-10 items-center gap-1.5 rounded-full border px-4 text-sm font-medium outline-none select-none focus-visible:ring-3",
      "transition-[background-color,border-color,color,scale] duration-150 ease-out motion-safe:active:scale-97 motion-reduce:transition-none",
      isSelected
        ? "border-primary bg-primary text-primary-foreground"
        : "bg-card text-foreground border-foreground/15 hover:bg-muted",
    )}
    onClick={onSelect}
    type="button"
  >
    {isSelected ? <CheckIcon aria-hidden className="size-4" /> : null}
    {children}
  </button>
);
