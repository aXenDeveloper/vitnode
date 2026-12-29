import { CheckIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";

interface SelectableCardProps {
  description: React.ReactNode;
  disabled?: boolean;
  icon: React.ReactNode;
  onSelect: () => void;
  selected: boolean;
  title: React.ReactNode;
}

export const SelectableCard = ({
  selected,
  disabled,
  onSelect,
  icon,
  title,
  description,
}: SelectableCardProps) => {
  return (
    <button
      aria-pressed={selected}
      disabled={disabled}
      className={cn(
        "focus-visible:ring-ring/50 ease-fluid flex w-full cursor-pointer items-center gap-3 rounded-lg border p-3 text-start transition-[color,background-color,border-color] duration-150 outline-none focus-visible:ring-3 disabled:pointer-events-none disabled:opacity-70 motion-reduce:transition-none",
        selected
          ? "bg-primary/5 border-primary/50"
          : "bg-card text-card-foreground border-border hover:border-foreground/20 hover:bg-muted/40",
      )}
      onClick={onSelect}
      type="button"
    >
      {icon}

      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="text-sm leading-relaxed font-medium">{title}</p>
        <p className="text-muted-foreground text-sm leading-relaxed">
          {description}
        </p>
      </div>

      <span
        className={cn(
          "flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors",
          selected
            ? "border-primary bg-primary text-primary-foreground"
            : "border-input",
        )}
      >
        <CheckIcon
          aria-hidden
          className={cn(
            "size-3 transition-[opacity,scale] duration-150 motion-reduce:transition-opacity",
            !selected && "opacity-0 motion-safe:scale-75",
          )}
        />
      </span>
    </button>
  );
};
