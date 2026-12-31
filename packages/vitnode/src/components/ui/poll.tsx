import { CheckCircleIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { useLocale } from "use-intl";

import { Checkbox } from "./checkbox";
import { Label } from "./label";
import { RadioGroup, RadioGroupItem } from "./radio-group";
import { SlidingNumber } from "./sliding-number";

export interface PollProps {
  "aria-label": string;
  className?: string;
  disabled?: boolean;
  labels: {
    votes: (count: number) => string;
    yourChoice: string;
  };
  /** One renders a radio group. Larger limits allow multiple selections. */
  maxChoices?: number;
  /** Omit to show a read-only ballot with the viewer's saved choices. */
  onValueChange?: (next: number[]) => void;
  options: readonly { id: number; label: string; image?: string }[];
  /** Only supply counts the viewer may see. The denominator is distinct voters. */
  results?: null | {
    options: readonly { id: number; votes: number }[];
    voters: number;
  };
  reveal?: boolean;
  value: readonly number[];
}

/** One controlled question. The caller owns submission and results visibility. */
export const Poll = ({
  "aria-label": label,
  className,
  disabled = false,
  labels,
  maxChoices = 1,
  onValueChange,
  options,
  results,
  reveal = false,
  value,
}: PollProps) => {
  const locale = useLocale();
  const percent = React.useMemo(
    () =>
      new Intl.NumberFormat(locale, {
        style: "percent",
        maximumFractionDigits: 0,
      }),
    [locale],
  );
  const counts = React.useMemo(
    () => new Map(results?.options.map(row => [row.id, row.votes])),
    [results],
  );
  const multiple = maxChoices > 1;
  const selectedIds = new Set(value);
  const full = multiple && value.length >= maxChoices;
  const Wrapper = onValueChange ? Label : "div";
  const rows = options.map(option => {
    const checked = selectedIds.has(option.id);
    const votes = counts.get(option.id) ?? 0;
    const share = results?.voters ? votes / results.voters : 0;
    return (
      <Wrapper
        className={cn(
          "text-foreground flex min-h-10 min-w-0 flex-col items-stretch gap-2 text-sm leading-6 font-medium",
          onValueChange && [
            "has-focus-visible:ring-ring/50 min-h-12 cursor-pointer touch-manipulation justify-center rounded-lg border px-3 py-2.5 transition-colors duration-150 select-none has-focus-visible:ring-2 has-data-disabled:cursor-not-allowed has-data-disabled:opacity-60 motion-reduce:transition-none",
            checked
              ? "border-primary bg-primary/10 text-foreground dark:bg-primary/20"
              : "border-input bg-background/60 text-foreground not-has-data-disabled:hover:border-primary/60 not-has-data-disabled:active:bg-primary/10",
          ],
        )}
        data-slot="poll-option"
        key={option.id}
      >
        <span className="flex flex-wrap items-center gap-2 @sm:gap-3">
          {onValueChange ? (
            multiple ? (
              <Checkbox
                checked={checked}
                className="border-muted-foreground/65 size-5 after:-inset-3"
                disabled={disabled || (!checked && full)}
                onCheckedChange={next =>
                  onValueChange(
                    next
                      ? [...value, option.id]
                      : value.filter(id => id !== option.id),
                  )
                }
              />
            ) : (
              <RadioGroupItem
                className="border-muted-foreground/65 size-5 after:-inset-3"
                disabled={disabled}
                value={String(option.id)}
              />
            )
          ) : null}
          <span
            className={cn(
              "flex min-w-0 flex-1 basis-24 items-center gap-1.5",
              !onValueChange && checked && "font-semibold",
            )}
          >
            {option.image ? (
              <img
                src={option.image}
                alt=""
                width={56}
                height={56}
                loading="lazy"
                className="size-14 shrink-0 rounded-md object-cover"
              />
            ) : null}
            <span className="min-w-0 wrap-anywhere">{option.label}</span>
            {!onValueChange && checked ? (
              <span
                className={cn(
                  "text-primary shrink-0",
                  reveal &&
                    "ease-fluid transition-[opacity,scale] duration-200 motion-reduce:transition-opacity starting:opacity-0 motion-safe:starting:scale-75",
                )}
                title={labels.yourChoice}
              >
                <CheckCircleIcon
                  aria-hidden
                  className="size-4.5"
                  weight="duotone"
                />
                <span className="sr-only">{labels.yourChoice}</span>
              </span>
            ) : null}
          </span>
          {results ? (
            <span className="ms-auto flex max-w-full flex-wrap items-center justify-end gap-2 leading-5 tabular-nums @sm:gap-4">
              <span className="text-muted-foreground inline-flex items-center gap-1 font-normal wrap-anywhere">
                <SlidingNumber value={votes} />
                {labels.votes(votes)}
              </span>
              <SlidingNumber
                className="min-w-12 justify-end font-semibold"
                formatter={percent}
                value={share}
              />
            </span>
          ) : null}
        </span>
        {results ? (
          <span
            aria-hidden
            data-slot="poll-track"
            className="bg-muted h-1.75 overflow-hidden rounded-full"
          >
            <span
              className={cn(
                "ease-fluid block h-full origin-left rounded-full transition-[transform,background-color] duration-250 motion-reduce:transition-none rtl:origin-right",
                checked ? "bg-primary" : "bg-muted-foreground/65",
                reveal && "motion-safe:starting:transform-[scaleX(0)]!",
              )}
              style={{ transform: `scaleX(${share})` }}
            />
          </span>
        ) : null}
      </Wrapper>
    );
  });
  return onValueChange && !multiple ? (
    <RadioGroup
      aria-label={label}
      className={cn("gap-2", className)}
      data-slot="poll"
      onValueChange={next => onValueChange([Number(next)])}
      value={value[0] === undefined ? null : String(value[0])}
    >
      {rows}
    </RadioGroup>
  ) : (
    <div
      aria-label={label}
      className={cn(
        "flex flex-col gap-2",
        !onValueChange && results && "gap-4",
        className,
      )}
      data-slot="poll"
      role="group"
    >
      {rows}
    </div>
  );
};
