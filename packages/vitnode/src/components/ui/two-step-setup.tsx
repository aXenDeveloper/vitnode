import { CheckIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";

import { StepSwap } from "@/components/step-transition";

import { ActionSwapIcon } from "./action-swap";

export interface TwoStepSetupProps {
  /**
   * What the current step shows, below the progress. It slides in the direction
   * of travel, its height glides, and focus moves into the new step. Leave it
   * out when the surrounding dialog already moves its steps.
   */
  children?: React.ReactNode;
  className?: string;
  /** Read after the title of a finished step, in place of its check mark. */
  completedLabel: string;
  /** Names the progress list for screen readers. */
  label: string;
  /** `"done"` checks both steps off. */
  step: "done" | 1 | 2;
  steps: readonly [string, string];
}

/**
 * Progress through a task with two steps, and optionally the steps themselves.
 * The surrounding form owns validation and navigation: change `step` and the
 * number, bar and content move forward or back.
 *
 * @example
 * <TwoStepSetup
 *   completedLabel="Complete"
 *   label="Account protection"
 *   step={step}
 *   steps={["Connect authenticator", "Save recovery codes"]}
 * >
 *   {step === 1 ? <ConnectApp /> : <SaveCodes />}
 * </TwoStepSetup>
 */
export const TwoStepSetup = ({
  children,
  className,
  completedLabel,
  label,
  step,
  steps,
}: TwoStepSetupProps) => {
  const hasPanel = children !== undefined;

  const progress = (
    <ol
      aria-label={label}
      aria-live="polite"
      className={cn(
        "grid grid-cols-2 gap-3 text-sm font-medium",
        !hasPanel && className,
      )}
      data-slot="two-step-setup"
    >
      {steps.map((title, index) => {
        const number = index + 1;
        const current = step === number;
        const complete = step === "done" || number < step;

        return (
          <li
            aria-current={current ? "step" : undefined}
            className="flex min-w-0 flex-col justify-between gap-2"
            key={title}
          >
            {/* The circle lines up with the first line, however many wrap. */}
            <div className="flex items-start gap-2">
              <span
                aria-hidden
                className={cn(
                  "ease-fluid grid size-6 shrink-0 place-items-center rounded-full tabular-nums transition-colors duration-200 motion-reduce:transition-none",
                  current && "bg-foreground text-background",
                  complete && "bg-primary/10 text-foreground",
                  !current && !complete && "bg-muted text-muted-foreground",
                )}
              >
                <ActionSwapIcon value={complete ? "check" : "number"}>
                  {complete ? <CheckIcon aria-hidden weight="bold" /> : number}
                </ActionSwapIcon>
              </span>
              <span
                className={cn(
                  "ease-fluid min-w-0 pt-0.5 leading-5 wrap-anywhere transition-colors duration-200 motion-reduce:transition-none",
                  !current && "text-muted-foreground",
                )}
              >
                {title}
                {complete ? (
                  <span className="sr-only"> {completedLabel}</span>
                ) : null}
              </span>
            </div>
            <span
              aria-hidden
              className="bg-muted h-1 overflow-hidden rounded-full"
            >
              <span
                className={cn(
                  "bg-primary ease-fluid block h-full rounded-full transition-transform duration-300 motion-reduce:transition-none",
                  !current &&
                    !complete &&
                    "-translate-x-full rtl:translate-x-full",
                )}
              />
            </span>
          </li>
        );
      })}
    </ol>
  );

  if (!hasPanel) return progress;

  return (
    <div className={cn("flex min-w-0 flex-col gap-6", className)}>
      {progress}
      <StepSwap direction={step === 1 ? "back" : "forward"} step={String(step)}>
        {children}
      </StepSwap>
    </div>
  );
};
