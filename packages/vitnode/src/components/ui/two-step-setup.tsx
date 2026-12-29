import { CheckIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";

/** Read-only progress. The surrounding form owns validation and navigation. */
export const TwoStepSetup = ({
  className,
  completedLabel,
  label,
  step,
  steps,
}: {
  className?: string;
  /** Announced in place of the check mark on the first step. */
  completedLabel: string;
  label: string;
  step: 1 | 2;
  steps: readonly [string, string];
}) => (
  <ol
    aria-label={label}
    aria-live="polite"
    className={cn("grid grid-cols-2 gap-3 text-sm font-medium", className)}
    data-slot="two-step-setup"
  >
    {steps.map((title, index) => {
      const number = index + 1;
      const current = step === number;
      const complete = number < step;

      return (
        <li
          aria-current={current ? "step" : undefined}
          className="flex min-w-0 flex-col justify-between gap-2"
          key={title}
        >
          <div
            className={cn(
              "flex items-center gap-2",
              !current && "text-muted-foreground",
            )}
          >
            <span
              aria-hidden
              className={cn(
                "flex size-6 shrink-0 items-center justify-center rounded-full tabular-nums",
                current && "bg-foreground text-background",
                complete && "bg-primary/10 text-foreground",
                !current && !complete && "bg-muted text-muted-foreground",
              )}
            >
              {complete ? <CheckIcon aria-hidden weight="bold" /> : number}
            </span>
            <span className="wrap-anywhere">
              {title}
              {complete ? (
                <span className="sr-only"> {completedLabel}</span>
              ) : null}
            </span>
          </div>
          <span
            aria-hidden
            className={cn(
              "ease-fluid h-1 rounded-full transition-colors duration-150 motion-reduce:transition-none",
              current || complete ? "bg-primary" : "bg-muted",
            )}
          />
        </li>
      );
    })}
  </ol>
);
