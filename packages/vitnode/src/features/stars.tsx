import { StarIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { useFormatter, useTranslations } from "use-intl";

const DEFAULT_MAX = 5;

const starsUpTo = (max: number): number[] =>
  Array.from({ length: max }, (_, index) => index + 1);

/**
 * A rating: "★ 4.5 (12)" for the average of `count` of them, or all the stars
 * for a single one.
 *
 * @example
 * ```tsx
 * <Stars count={bike.reviews.count} value={bike.reviews.average} />
 * ```
 */
export const Stars = ({
  className,
  count,
  max = DEFAULT_MAX,
  value,
}: {
  className?: string;
  /** How many ratings `value` is the average of. */
  count?: number;
  /** The most stars there are, 5 unless set. */
  max?: number;
  /** `null`, like the average before the first rating, shows nothing. */
  value: null | number;
}) => {
  const t = useTranslations("core.features");
  const format = useFormatter();
  if (value === null) return null;
  const number = format.number(value, { maximumFractionDigits: 1 });
  const label =
    count === undefined
      ? t("stars", { max, value: number })
      : t("stars_average", { count, max, value: number });

  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 text-sm tabular-nums",
        className,
      )}
    >
      <span className="sr-only">{label}</span>
      {count === undefined ? (
        starsUpTo(max).map(star => (
          <StarIcon
            aria-hidden
            className={cn(
              "size-4",
              star <= value
                ? "text-amber-500 dark:text-amber-400"
                : "text-muted-foreground/40",
            )}
            key={star}
            weight="fill"
          />
        ))
      ) : (
        <span aria-hidden className="inline-flex items-center gap-1">
          <StarIcon
            className="size-4 text-amber-500 dark:text-amber-400"
            weight="fill"
          />
          <span className="text-foreground font-medium">{number}</span>
          <span className="text-muted-foreground">
            ({format.number(count)})
          </span>
        </span>
      )}
    </span>
  );
};

/** Stars to click, or to choose with the arrow keys: a group of radio buttons. */
export const StarsInput = ({
  disabled = false,
  label,
  max = DEFAULT_MAX,
  onChange,
  value,
  ...props
}: Omit<React.ComponentProps<"fieldset">, "onChange"> & {
  /** What is rated, for screen readers. */
  label: string;
  max?: number;
  onChange: (value: number) => void;
  value: null | number;
}) => {
  const t = useTranslations("core.features");
  const name = React.useId();
  const [pointed, setPointed] = React.useState<null | number>(null);
  const shown = pointed ?? value ?? 0;

  return (
    <fieldset
      {...props}
      className={cn("-mx-1 flex w-fit", props.className)}
      disabled={disabled}
      onPointerLeave={() => setPointed(null)}
    >
      <legend className="sr-only">{label}</legend>
      {starsUpTo(max).map(star => (
        <label
          className={cn(
            "has-focus-visible:outline-ring relative grid size-8 place-items-center rounded-md has-focus-visible:outline-2 pointer-coarse:size-11",
            disabled ? "opacity-60" : "cursor-pointer",
          )}
          key={star}
          onPointerEnter={event => {
            if (!disabled && event.pointerType === "mouse") setPointed(star);
          }}
        >
          <input
            checked={value === star}
            className="sr-only"
            name={name}
            onChange={() => onChange(star)}
            type="radio"
            value={star}
          />
          <span className="sr-only">
            {t("stars", { max, value: String(star) })}
          </span>
          <StarIcon
            aria-hidden
            className={cn(
              "size-6 transition-colors motion-reduce:transition-none",
              star <= shown
                ? "text-amber-500 dark:text-amber-400"
                : "text-muted-foreground/50",
            )}
            weight={star <= shown ? "fill" : "regular"}
          />
        </label>
      ))}
    </fieldset>
  );
};
