import { MinusIcon, PlusIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { Button } from "./button";
import { SlidingNumber } from "./sliding-number";

const clampCounterValue = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/**
 * A number with decrease and increase buttons (translated labels), controlled
 * (`value`) or uncontrolled (`defaultValue`, default `0`). Each press moves by
 * `step` (default `1`) within `min` and `max` (unbounded by default) and calls
 * `onValueChange`.
 */
function Counter({
  className,
  defaultValue = 0,
  disabled = false,
  max = Number.POSITIVE_INFINITY,
  min = Number.NEGATIVE_INFINITY,
  onValueChange,
  step = 1,
  value,
  ...props
}: Omit<React.ComponentProps<"div">, "defaultValue" | "onChange"> & {
  defaultValue?: number;
  disabled?: boolean;
  max?: number;
  min?: number;
  onValueChange?: (value: number) => void;
  step?: number;
  value?: number;
}) {
  const t = useTranslations("core.global");
  const [uncontrolledValue, setUncontrolledValue] = React.useState(() =>
    clampCounterValue(defaultValue, min, max),
  );
  const current = value ?? uncontrolledValue;

  const change = (direction: -1 | 1) => {
    const next = clampCounterValue(current + direction * step, min, max);
    if (next === current) return;

    setUncontrolledValue(next);
    onValueChange?.(next);
  };

  return (
    <div
      className={cn(
        "bg-card inline-flex items-center gap-1 rounded-lg border p-1 shadow-xs",
        className,
      )}
      data-slot="counter"
      role="group"
      {...props}
    >
      <Button
        aria-label={t("decrease")}
        className="rounded-sm transition-[background-color,color,scale] active:not-aria-[haspopup]:not-in-data-[slot=button-group]:scale-95"
        disabled={disabled || current <= min}
        onClick={() => {
          change(-1);
        }}
        size="icon-sm"
        variant="ghost"
      >
        <MinusIcon aria-hidden weight="duotone" />
      </Button>
      <output
        aria-live="polite"
        className="flex min-w-8 justify-center px-1 text-sm font-medium tabular-nums"
        data-slot="counter-value"
      >
        <SlidingNumber value={current} />
      </output>
      <Button
        aria-label={t("increase")}
        className="rounded-sm transition-[background-color,color,scale] active:not-aria-[haspopup]:not-in-data-[slot=button-group]:scale-95"
        disabled={disabled || current >= max}
        onClick={() => {
          change(1);
        }}
        size="icon-sm"
        variant="ghost"
      >
        <PlusIcon aria-hidden weight="duotone" />
      </Button>
    </div>
  );
}

export { Counter };
