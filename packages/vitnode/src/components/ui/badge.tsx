import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";
import { useLocale } from "use-intl";

import { FEEDBACK_TONE_TEXT, SOLID_PRIMARY_SURFACE } from "./feedback-tone";
import { SlidingNumber } from "./sliding-number";
import { countFormatter } from "./sliding-number-utils";

/** The badge surface, size and color classes for styling another element. */
const badgeVariants = cva(
  "group/badge inline-flex w-fit max-w-full shrink-0 items-center justify-center gap-1 overflow-hidden rounded-4xl px-2 text-xs font-medium whitespace-nowrap tabular-nums ease-fluid transition-[color,background-color,filter] duration-150 focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 has-data-[icon=inline-end]:pe-1.5 has-data-[icon=inline-start]:ps-1.5 aria-invalid:ring-1 aria-invalid:ring-destructive motion-reduce:transition-none [&>svg]:pointer-events-none [&>svg]:size-3! [&>svg]:shrink-0",
  {
    variants: {
      size: {
        sm: "h-5",
        md: "h-5.5 gap-1.5 px-2.5",
      },
      variant: {
        default: [
          SOLID_PRIMARY_SURFACE,
          "[&:is(a,button)]:hover:brightness-95",
        ],
        secondary:
          "bg-muted text-muted-foreground [&:is(a,button)]:hover:bg-foreground/10",
        info: [
          FEEDBACK_TONE_TEXT.info,
          "bg-primary/10 [&:is(a,button)]:hover:bg-primary/15 dark:bg-primary/20 dark:[&:is(a,button)]:hover:bg-primary/25",
        ],
        destructive: [
          FEEDBACK_TONE_TEXT.destructive,
          "bg-destructive-soft [&:is(a,button)]:hover:bg-destructive/15 dark:[&:is(a,button)]:hover:bg-destructive/25",
        ],
        success: [
          FEEDBACK_TONE_TEXT.success,
          "bg-success-soft [&:is(a,button)]:hover:bg-success/15 dark:[&:is(a,button)]:hover:bg-success/25",
        ],
        warning: [
          FEEDBACK_TONE_TEXT.warning,
          "bg-warn-soft [&:is(a,button)]:hover:bg-warn/15 dark:[&:is(a,button)]:hover:bg-warn/25",
        ],
        outline:
          "border border-border text-muted-foreground [&:is(a,button)]:hover:bg-muted [&:is(a,button)]:hover:text-foreground",
        ghost:
          "text-muted-foreground [&:is(a,button)]:hover:bg-muted [&:is(a,button)]:hover:text-foreground",
        link: "text-primary underline-offset-4 hover:underline",
      },
    },
    defaultVariants: {
      size: "sm",
      variant: "default",
    },
  },
);

const BadgeCount = ({ count, max }: { count: number; max: number }) => {
  const formatter = countFormatter(useLocale(), false);
  const value = Math.max(0, Math.trunc(count));
  const limit = Number.isFinite(max) ? Math.max(0, Math.trunc(max)) : 99;

  return (
    <span className="inline-flex items-center">
      <SlidingNumber formatter={formatter} value={Math.min(value, limit)} />
      {value > limit && "+"}
    </span>
  );
};

/**
 * A short label or count. Status variants show a leading dot by default.
 * An SVG replaces the dot. Use `live` for ongoing work and give standalone
 * counts an accessible label with the full number and what it counts.
 *
 * @example
 * <Badge live variant="info">Syncing</Badge>
 * <Badge aria-label="128 unread messages" count={128} />
 */
const Badge = ({
  children,
  className,
  count,
  dot,
  live = false,
  max = 99,
  size = "sm",
  variant = "default",
  render,
  ...props
}: useRender.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & {
    /** Replaces the label and dot with a nonnegative integer count. */
    count?: number;
    /** Overrides the default dot for the chosen variant. */
    dot?: boolean;
    /** Shows a pulsing dot, static with reduced motion. */
    live?: boolean;
    /** Counts above this value show the limit followed by a plus sign. */
    max?: number;
  }) => {
  const status =
    variant === "info" ||
    variant === "success" ||
    variant === "warning" ||
    variant === "destructive";
  const showDot = live || (dot ?? status);
  const badge = useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn(
          badgeVariants({ size, variant }),
          count !== undefined && "min-w-5 px-1.5 data-[size=md]:min-w-5.5",
          className,
        ),
        children:
          count !== undefined ? (
            <BadgeCount count={count} max={max} />
          ) : (
            <>
              {showDot && (
                <span
                  aria-hidden="true"
                  className={cn(
                    "grid size-1.5 shrink-0 place-content-center rounded-full bg-current group-has-[svg]/badge:hidden",
                    live &&
                      "motion-safe:after:size-2 motion-safe:after:animate-ping motion-safe:after:rounded-full motion-safe:after:bg-current/50 motion-safe:after:[animation-duration:1.8s] motion-safe:after:[animation-timing-function:var(--ease-fluid)]",
                  )}
                  data-icon="inline-start"
                />
              )}
              {typeof children === "string" ? (
                <span className="truncate">{children}</span>
              ) : (
                children
              )}
            </>
          ),
      },
      props,
    ),
    render,
    state: {
      slot: "badge",
      size,
      variant,
    },
  });

  return count !== undefined && !Number.isFinite(count) ? null : badge;
};

export { Badge, badgeVariants };
