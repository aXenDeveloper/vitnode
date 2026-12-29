import { CalculatorIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";

export interface CostEstimateProps extends Omit<
  React.ComponentProps<"output">,
  "children" | "value"
> {
  /** An estimate in major currency units. Null means pricing is unavailable. */
  amount: null | number;
  currency?: string;
  /** Explain the scope and assumptions behind the estimate. */
  description?: React.ReactNode;
  label: React.ReactNode;
  locale: string;
  unavailable: React.ReactNode;
}

/** A live cost preview. Very small nonzero amounts never display as free. */
export const CostEstimate = ({
  amount,
  className,
  currency = "USD",
  description,
  label,
  locale,
  unavailable,
  ...props
}: CostEstimateProps) => {
  const format = new Intl.NumberFormat(locale, {
    currency,
    maximumFractionDigits: 6,
    style: "currency",
  });
  const known = amount !== null && Number.isFinite(amount) && amount >= 0;

  return (
    <output
      aria-atomic="true"
      className={cn(
        "bg-muted/50 text-foreground flex min-w-0 flex-col gap-1 rounded-lg border px-3 py-2.5 text-sm wrap-anywhere",
        className,
      )}
      data-slot="cost-estimate"
      {...props}
    >
      <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span className="flex items-center gap-2 font-medium">
          <CalculatorIcon
            aria-hidden
            className="text-muted-foreground size-4 shrink-0"
          />
          {label}
        </span>
        <span
          className={cn(
            "font-semibold tabular-nums",
            !known && "text-muted-foreground",
          )}
        >
          {known
            ? amount > 0 && amount < 0.000001
              ? `<${format.format(0.000001)}`
              : format.format(amount)
            : unavailable}
        </span>
      </span>
      {description != null && (
        <span className="text-muted-foreground text-xs leading-relaxed">
          {description}
        </span>
      )}
    </output>
  );
};
