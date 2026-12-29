import { cn } from "cn";
import { useMemo } from "react";
import { useLocale } from "use-intl";

import { SlidingNumber } from "./sliding-number";

export interface TokenBudgetProps {
  className?: string;
  /** A translated name identifying which tokens are counted. */
  label: string;
  limit: number;
  /** Token count in the same units as the limit. */
  value: number;
}

/** Show the exact token allocation, including any excess beyond the meter. */
export const TokenBudget = ({
  className,
  label,
  limit,
  value,
}: TokenBudgetProps) => {
  const locale = useLocale();
  const formatter = useMemo(() => new Intl.NumberFormat(locale), [locale]);

  if (
    !Number.isSafeInteger(limit) ||
    limit <= 0 ||
    !Number.isSafeInteger(value) ||
    value < 0
  ) {
    return null;
  }

  const bounded = Math.min(value, limit);
  const over = value > limit;
  const formattedLimit = formatter.format(limit);

  return (
    <div
      aria-label={label}
      aria-valuemax={limit}
      aria-valuemin={0}
      aria-valuenow={bounded}
      aria-valuetext={`${formatter.format(value)} / ${formattedLimit}`}
      className={cn("flex flex-wrap items-center gap-x-3 gap-y-1.5", className)}
      data-slot="token-budget"
      role="meter"
    >
      <div
        aria-hidden
        className="bg-foreground/10 h-1.5 min-w-16 flex-1 overflow-hidden rounded-full"
      >
        <div
          className={cn(
            "ease-fluid h-full origin-left rounded-full transition-transform duration-200 motion-reduce:transition-none rtl:origin-right",
            over ? "bg-destructive" : "bg-primary",
          )}
          style={{ transform: `scaleX(${bounded / limit})` }}
        />
      </div>
      <span
        aria-hidden
        className="text-muted-foreground inline-flex items-center gap-1 font-mono text-xs tabular-nums"
        dir="ltr"
      >
        <SlidingNumber
          className={over ? "text-destructive" : "text-foreground"}
          formatter={formatter}
          value={value}
        />
        <span>/</span>
        {formattedLimit}
      </span>
    </div>
  );
};
