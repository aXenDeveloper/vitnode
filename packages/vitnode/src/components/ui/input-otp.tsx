import { CheckCircleIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import {
  OTPInput,
  OTPInputContext,
  REGEXP_ONLY_CHARS,
  REGEXP_ONLY_DIGITS,
  REGEXP_ONLY_DIGITS_AND_CHARS,
} from "input-otp";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import React from "react";

import { MotionFeatures } from "@/components/motion-features";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

const FocusRingContext = React.createContext<string | undefined>(undefined);
const easeOut = [0.22, 1, 0.36, 1] as const;
const slotValueHidden = { opacity: 0, y: 4, scale: 0.97 };
const slotValueVisible = { opacity: 1, y: 0, scale: 1 };

// Keep letters intact so a numeric field can reject a paste containing prose.
const compactCode = (code: string) => code.replace(/[\s-]+/g, "");

/**
 * A one-time code with one native input for autofill, paste and keyboard
 * selection. Built-in patterns accept pasted spaces and hyphens between
 * groups. Supply `pasteTransformer` to override this behavior.
 *
 * Set `aria-invalid` on a rejected attempt. Only pass `verifiedLabel` after
 * verification succeeds, since filling the last slot only means completion.
 */
function InputOTP({
  className,
  containerClassName,
  disabled = false,
  isVerifying = false,
  verifiedLabel,
  pattern,
  pasteTransformer,
  ...props
}: React.ComponentProps<typeof OTPInput> & {
  /** Lock the field and pulse the slots while the code is checked. */
  isVerifying?: boolean;
  /** Localized confirmation that replaces the slots and locks the input. */
  verifiedLabel?: string;
}) {
  const ringId = React.useId();
  const [navigating, setNavigating] = React.useState(false);
  const reduced = useReducedMotion();
  const invalid =
    props["aria-invalid"] === true || props["aria-invalid"] === "true";
  const verified = !!verifiedLabel && !invalid;
  const grouped =
    pattern === REGEXP_ONLY_DIGITS ||
    pattern === REGEXP_ONLY_CHARS ||
    pattern === REGEXP_ONLY_DIGITS_AND_CHARS;

  return (
    <MotionFeatures withLayoutAndDrag>
      <m.div
        animate={{ x: invalid && !reduced ? [0, -4, 4, -2, 2, 0] : 0 }}
        className="relative min-w-0"
        data-slot="input-otp-field"
        initial={false}
        onKeyDownCapture={({ key }) =>
          setNavigating(
            key.startsWith("Arrow") || key === "Home" || key === "End",
          )
        }
        onPointerDownCapture={() => setNavigating(false)}
        transition={{ duration: 0.28, ease: "easeInOut" }}
      >
        <FocusRingContext.Provider value={navigating ? undefined : ringId}>
          <OTPInput
            aria-busy={isVerifying || undefined}
            className={cn(
              "outline-none disabled:cursor-not-allowed",
              className,
            )}
            containerClassName={cn(
              "cn-input-otp group/input-otp ease-fluid flex min-w-0 items-center gap-1.5 transition-[opacity,scale] duration-200 motion-reduce:transition-opacity",
              disabled && "opacity-50",
              verified && "opacity-0 motion-safe:scale-97",
              isVerifying &&
                "motion-safe:**:data-[slot=input-otp-slot]:animate-pulse",
              containerClassName,
            )}
            data-slot="input-otp"
            disabled={disabled || isVerifying || verified}
            inputMode={
              pattern === REGEXP_ONLY_CHARS ||
              pattern === REGEXP_ONLY_DIGITS_AND_CHARS
                ? "text"
                : "numeric"
            }
            pasteTransformer={
              pasteTransformer ?? (grouped ? compactCode : undefined)
            }
            pattern={pattern}
            spellCheck={false}
            {...props}
          />
        </FocusRingContext.Provider>
        <div
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
          role="status"
        >
          <AnimatePresence initial={false}>
            {verified && (
              <m.span
                animate={{ opacity: 1, scale: 1 }}
                className="bg-success-soft text-success inline-flex max-w-full items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium"
                exit={{
                  opacity: 0,
                  transition: { duration: 0.13, ease: easeOut },
                }}
                initial={{ opacity: 0, scale: reduced ? 1 : 0.97 }}
                transition={{ duration: 0.2, ease: easeOut }}
              >
                <CheckCircleIcon
                  aria-hidden
                  className="size-5 shrink-0"
                  weight="duotone"
                />
                <span className="truncate">{verifiedLabel}</span>
              </m.span>
            )}
          </AnimatePresence>
        </div>
      </m.div>
    </MotionFeatures>
  );
}

/** A row of {@link InputOTPSlot}s. */
function InputOTPGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn("flex min-w-0 items-center gap-1.5", className)}
      data-slot="input-otp-group"
      {...props}
    />
  );
}

/**
 * The slot at `index` animates its character in and out and shows a caret
 * while active.
 */
function InputOTPSlot({
  index,
  className,
  style,
  ...props
}: React.ComponentProps<"div"> & {
  index: number;
}) {
  const inputOTPContext = React.use(OTPInputContext);
  const { char, hasFakeCaret, isActive } = inputOTPContext?.slots[index] ?? {};
  const shouldReduceMotion = useReducedMotion();
  const ringId = React.use(FocusRingContext);
  const singleSelection =
    isActive &&
    !inputOTPContext.slots[index - 1]?.isActive &&
    !inputOTPContext.slots[index + 1]?.isActive;

  return (
    <div
      aria-hidden="true"
      className={cn(
        "bg-card text-card-foreground border-border ease-fluid data-filled:border-input group-has-aria-invalid/input-otp:border-destructive group-has-aria-invalid/input-otp:bg-destructive-soft relative flex h-14 w-12 min-w-0 items-center justify-center rounded-md border text-xl font-medium tabular-nums slashed-zero shadow-xs transition-[background-color,border-color] duration-200 data-active:z-10 motion-reduce:transition-none",
        className,
      )}
      data-active={isActive ? "" : undefined}
      data-filled={char ? "" : undefined}
      data-slot="input-otp-slot"
      style={{ animationDelay: `${index * 70}ms`, ...style }}
      {...props}
    >
      {isActive && (
        <m.span
          className="border-ring ring-ring/15 group-has-aria-invalid/input-otp:border-destructive group-has-aria-invalid/input-otp:ring-destructive/15 pointer-events-none absolute -inset-px rounded-[inherit] border-2 ring-4"
          layoutId={singleSelection && !shouldReduceMotion ? ringId : undefined}
          transition={{ duration: 0.18, ease: "easeInOut" }}
        />
      )}
      <AnimatePresence initial={false}>
        {char ? (
          <m.span
            animate={slotValueVisible}
            className="absolute"
            data-slot="input-otp-slot-value"
            exit={{
              opacity: 0,
              y: shouldReduceMotion ? 0 : -3,
              transition: { duration: 0.13, ease: easeOut },
            }}
            initial={shouldReduceMotion ? { opacity: 0 } : slotValueHidden}
            key={char}
            transition={{ duration: 0.17, ease: easeOut }}
          >
            {char}
          </m.span>
        ) : null}
      </AnimatePresence>
      {hasFakeCaret ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="motion-safe:animate-caret-blink bg-foreground h-5 w-0.5 rounded-full" />
        </div>
      ) : null}
    </div>
  );
}

/** A decorative dash between groups, hidden from screen readers. */
function InputOTPSeparator({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "bg-muted-foreground/40 h-0.5 w-2 shrink-0 rounded-full",
        className,
      )}
      data-slot="input-otp-separator"
      {...props}
    />
  );
}

export {
  InputOTP,
  InputOTPGroup,
  InputOTPSeparator,
  InputOTPSlot,
  REGEXP_ONLY_CHARS,
  REGEXP_ONLY_DIGITS,
  REGEXP_ONLY_DIGITS_AND_CHARS,
};
