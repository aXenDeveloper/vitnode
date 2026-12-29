import { cn } from "cn";
import { useId } from "react";

interface UsageMeterProps {
  /** Visible resource name or remaining allowance. */
  label: string;
  /** Quota in the same units as value. Null means unlimited, zero means disabled. */
  limit: null | number;
  /** Amount consumed, including any pending reservations. */
  value: number;
  /** Localized reading, including units or a description of an unbounded plan. */
  valueText: string;
  /** Optional secondary information, such as a reset date. */
  description?: string;
  /** Optional short reading shown in place of valueText, such as a percentage. */
  summary?: string;
  /** Severity supplied by the quota policy. */
  tone?: "critical" | "normal" | "warning";
  /** Additional classes on the outer container. */
  className?: string;
}

/**
 * Displays a quota in twenty equal segments. Only a finite, positive allowance
 * has a numeric scale. Other plans show their text without a meter.
 * @example
 * <UsageMeter label="Storage" limit={20} value={8} valueText="8 of 20 GB" />
 */
export const UsageMeter = ({
  className,
  description,
  label,
  limit,
  summary,
  tone = "normal",
  value,
  valueText,
}: UsageMeterProps) => {
  const labelId = useId();
  const descriptionId = useId();
  const bounded =
    limit !== null &&
    Number.isFinite(limit) &&
    limit > 0 &&
    Number.isFinite(value);
  const current = bounded ? Math.min(Math.max(value, 0), limit) : 0;

  return (
    <div
      className={cn(
        "flex w-full min-w-0 flex-col gap-2 text-sm tabular-nums",
        className,
      )}
      data-slot="usage-meter"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 wrap-anywhere">
        <span className="font-medium" id={labelId}>
          {label}
        </span>
        <span
          className={cn(
            "font-medium",
            bounded && tone === "critical" && "text-destructive",
          )}
        >
          {bounded ? (summary ?? valueText) : valueText}
        </span>
      </div>
      {bounded ? (
        <div
          aria-describedby={description ? descriptionId : undefined}
          aria-labelledby={labelId}
          aria-valuemax={limit}
          aria-valuemin={0}
          aria-valuenow={current}
          aria-valuetext={valueText}
          className="bg-foreground/10 h-3 overflow-hidden rounded-xs"
          data-slot="usage-meter-track"
          role="meter"
          style={{
            maskImage:
              "repeating-linear-gradient(to right, black 0 calc(5% - 2px), transparent calc(5% - 2px) 5%)",
          }}
        >
          <div
            className={cn(
              "ease-fluid h-full origin-left transition-transform duration-200 motion-reduce:transition-none rtl:origin-right",
              tone === "critical"
                ? "bg-destructive"
                : tone === "warning"
                  ? "bg-warn"
                  : "bg-primary",
            )}
            data-slot="usage-meter-fill"
            style={{ transform: `scaleX(${current / limit})` }}
          />
        </div>
      ) : null}
      {description ? (
        <span
          className="text-muted-foreground text-xs wrap-anywhere"
          id={descriptionId}
        >
          {description}
        </span>
      ) : null}
    </div>
  );
};
