import { cn } from "cn";
import React from "react";
import { useLocale } from "use-intl";

import { Alert, AlertTitle } from "./alert";
import { AlertReveal } from "./alert-reveal";
import { SlidingNumber } from "./sliding-number";
import { StackedBar } from "./stacked-bar";
import { ValueSwap } from "./value-swap";

export interface CostEstimateProps extends Omit<
  React.ComponentProps<"div">,
  "action" | "children"
> {
  /** A button in the warning when the estimate passes `credits`, e.g. to add credits. */
  action?: React.ReactNode;
  /** An estimate in major currency units. Null means pricing is unavailable. */
  amount: null | number;
  /** What's left to spend, in the same currency. Adds a meter and a warning. */
  credits?: number;
  /** @default "USD" */
  currency?: string;
  /** Explain the scope and assumptions behind the estimate. */
  description?: React.ReactNode;
  /** Fades the figures while a new estimate is on its way. */
  estimating?: boolean;
  /** Translated text. Amounts arrive formatted. */
  labels: {
    cost: string;
    /** Names the credits meter. Needed with `credits`. */
    credits?: string;
    /** The warning when the estimate passes `credits`. */
    over?: (missing: string) => string;
    time?: string;
    tokens?: string;
    /** Shown in place of an unknown cost. */
    unavailable: string;
    /** Wraps the rolling cost, e.g. "Uses $0.42 of $7.00 left". */
    uses?: (cost: React.ReactNode, credits: string) => React.ReactNode;
  };
  /** Estimated duration. */
  seconds?: number;
  /** Estimated token count. */
  tokens?: number;
}

/** The smallest amount shown. Anything below it reads as "less than", never as free. */
const SMALLEST = 0.000001;

const Figure = ({
  children,
  label,
}: {
  children: React.ReactNode;
  label: string;
}) => (
  <div className="-ms-px -mt-px flex min-w-min flex-1 basis-20 flex-col gap-1 border-s border-t px-3 py-2.5">
    <dt className="text-muted-foreground text-xs">{label}</dt>
    <dd className="flex min-w-0 items-center text-base leading-6 font-semibold tabular-nums">
      {children}
    </dd>
  </div>
);

const Approx = ({ children = "~" }: { children?: string }) => (
  <span className="text-muted-foreground font-normal">{children}</span>
);

/**
 * The bill before a request runs: tokens, cost and time, and how much of the
 * remaining credits it takes. Very small nonzero amounts never display as free.
 * Place it in a `CardContent`, next to the model picker.
 *
 * @example
 * <CostEstimate amount={0.42} labels={{ cost: "Cost", tokens: "Tokens", unavailable: "No price" }} tokens={184_000} />
 */
export const CostEstimate = ({
  action,
  amount,
  className,
  credits,
  currency = "USD",
  description,
  estimating = false,
  labels,
  seconds,
  tokens,
  ...props
}: CostEstimateProps) => {
  const locale = useLocale();
  const formats = React.useMemo(
    () => ({
      minutes: new Intl.NumberFormat(locale, {
        style: "unit",
        unit: "minute",
        unitDisplay: "narrow",
      }),
      money: new Intl.NumberFormat(locale, {
        currency,
        maximumFractionDigits: 6,
        style: "currency",
      }),
      seconds: new Intl.NumberFormat(locale, {
        style: "unit",
        unit: "second",
        unitDisplay: "narrow",
      }),
      tokens: new Intl.NumberFormat(locale, {
        maximumFractionDigits: 1,
        notation: "compact",
      }),
    }),
    [currency, locale],
  );
  const known = amount !== null && Number.isFinite(amount) && amount >= 0;
  const value = known ? amount : 0;
  const isTiny = value > 0 && value < SMALLEST;
  const shown = isTiny ? SMALLEST : value;
  const prefix = isTiny ? "<" : value > 0 ? "~" : "";
  const costText = known
    ? `${prefix}${formats.money.format(shown)}`
    : labels.unavailable;
  const missing = credits === undefined ? 0 : value - credits;
  const isOver = missing > 0;
  const duration = seconds === undefined ? 0 : Math.round(seconds);
  const minutes = Math.floor(duration / 60);

  return (
    <div
      aria-busy={estimating || undefined}
      className={cn("flex min-w-0 flex-col text-sm wrap-break-word", className)}
      data-slot="cost-estimate"
      {...props}
    >
      <dl
        className={cn(
          "bg-muted/60 ease-fluid flex flex-wrap overflow-hidden rounded-lg transition-opacity duration-150 motion-reduce:transition-none",
          estimating && "opacity-50",
        )}
      >
        {tokens !== undefined && labels.tokens !== undefined && (
          <Figure label={labels.tokens}>
            <Approx />
            <SlidingNumber formatter={formats.tokens} value={tokens} />
          </Figure>
        )}
        <Figure label={labels.cost}>
          <ValueSwap swapKey={known ? "known" : "unavailable"}>
            {known ? (
              <span className="flex h-6 items-center">
                {prefix && <Approx>{prefix}</Approx>}
                <SlidingNumber formatter={formats.money} value={shown} />
              </span>
            ) : (
              <span className="text-muted-foreground flex h-6 items-center font-medium">
                {labels.unavailable}
              </span>
            )}
          </ValueSwap>
        </Figure>
        {seconds !== undefined && labels.time !== undefined && (
          <Figure label={labels.time}>
            <Approx />
            {/* Minutes come and go with the whole figure, never beside old seconds. */}
            <ValueSwap swapKey={minutes > 0 ? "minutes" : "seconds"}>
              <span className="flex h-6 items-center gap-1">
                {minutes > 0 && (
                  <SlidingNumber formatter={formats.minutes} value={minutes} />
                )}
                <SlidingNumber
                  formatter={formats.seconds}
                  value={duration - minutes * 60}
                />
              </span>
            </ValueSwap>
          </Figure>
        )}
      </dl>
      <span className="sr-only" role="status">
        {estimating ? "" : `${labels.cost}: ${costText}`}
      </span>
      {description != null && (
        <p className="text-muted-foreground pt-2 leading-relaxed text-pretty">
          {description}
        </p>
      )}
      {credits !== undefined && labels.credits !== undefined && (
        <>
          <div className="flex flex-col gap-2 pt-4">
            <div
              aria-hidden
              className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1"
            >
              <span className="font-medium">{labels.credits}</span>
              <span className="text-muted-foreground flex flex-wrap items-center gap-x-1 tabular-nums">
                {labels.uses?.(
                  <SlidingNumber
                    className="text-foreground font-medium"
                    formatter={formats.money}
                    value={shown}
                  />,
                  formats.money.format(credits),
                )}
              </span>
            </div>
            <div
              aria-label={labels.credits}
              aria-valuemax={credits}
              aria-valuemin={0}
              aria-valuenow={Math.min(value, credits)}
              aria-valuetext={`${costText} / ${formats.money.format(credits)}`}
              role="meter"
            >
              <StackedBar
                className="h-1.5"
                max={credits}
                parts={[
                  {
                    color: isOver ? "var(--chart-2)" : "var(--primary)",
                    id: "cost",
                    value: isOver ? credits : value,
                  },
                ]}
              />
            </div>
          </div>
          <AlertReveal className="pt-3">
            {isOver && labels.over ? (
              <Alert className="items-center" variant="warning">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                  <AlertTitle>
                    {labels.over(formats.money.format(missing))}
                  </AlertTitle>
                  {action}
                </div>
              </Alert>
            ) : null}
          </AlertReveal>
        </>
      )}
    </div>
  );
};
