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

const easeOut = [0.22, 1, 0.36, 1] as const;

// Keep letters intact so a numeric field can reject a paste containing prose.
const compactCode = (code: string) => code.replace(/[\s-]+/g, "");

/** The keyboard for a pattern, and the paste cleanup the built-in ones get. */
const patternDefaults = (pattern: string | undefined) => {
  const acceptsLetters =
    pattern === REGEXP_ONLY_CHARS || pattern === REGEXP_ONLY_DIGITS_AND_CHARS;

  return {
    inputMode: acceptsLetters ? "text" : "numeric",
    pasteTransformer:
      acceptsLetters || pattern === REGEXP_ONLY_DIGITS
        ? compactCode
        : undefined,
  } as const;
};

/** Fades in over the slots; mounted throughout, so screen readers announce it. */
const VerifiedStatus = ({
  label,
  reduced,
}: {
  label: string | undefined;
  reduced: boolean;
}) => (
  <div
    className="pointer-events-none absolute inset-0 flex items-center justify-center"
    role="status"
  >
    <AnimatePresence initial={false}>
      {label && (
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
          <span className="truncate">{label}</span>
        </m.span>
      )}
    </AnimatePresence>
  </div>
);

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
  const reduced = useReducedMotion();
  const invalid =
    props["aria-invalid"] === true || props["aria-invalid"] === "true";
  const verified = !!verifiedLabel && !invalid;
  const defaults = patternDefaults(pattern);

  return (
    <MotionFeatures>
      <m.div
        animate={{ x: invalid && !reduced ? [0, -4, 4, -2, 2, 0] : 0 }}
        className="relative min-w-0"
        data-slot="input-otp-field"
        initial={false}
        transition={{ duration: 0.28, ease: "easeInOut" }}
      >
        <OTPInput
          aria-busy={isVerifying || undefined}
          className={cn("outline-none disabled:cursor-not-allowed", className)}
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
          inputMode={defaults.inputMode}
          pasteTransformer={pasteTransformer ?? defaults.pasteTransformer}
          pattern={pattern}
          spellCheck={false}
          {...props}
        />
        <VerifiedStatus
          label={verified ? verifiedLabel : undefined}
          reduced={reduced}
        />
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

/** Shows the current character and focus immediately, including on paste. */
function InputOTPSlot({
  index,
  className,
  style,
  ...props
}: React.ComponentProps<"div"> & {
  index: number;
}) {
  const { char, hasFakeCaret, isActive } =
    React.use(OTPInputContext)?.slots[index] ?? {};

  return (
    <div
      aria-hidden="true"
      className={cn(
        "bg-card text-card-foreground border-border ease-fluid data-filled:border-input group-has-aria-invalid/input-otp:border-destructive group-has-aria-invalid/input-otp:bg-destructive-soft relative flex h-14 w-12 min-w-0 items-center justify-center rounded-md border text-xl font-medium tabular-nums shadow-xs transition-[background-color,border-color] duration-200 data-active:z-10 motion-reduce:transition-none",
        className,
      )}
      data-active={isActive ? "" : undefined}
      data-filled={char ? "" : undefined}
      data-slot="input-otp-slot"
      style={{ animationDelay: `${Math.min(index * 40, 300)}ms`, ...style }}
      {...props}
    >
      {isActive && (
        <span className="border-ring ring-ring/15 group-has-aria-invalid/input-otp:border-destructive group-has-aria-invalid/input-otp:ring-destructive/15 pointer-events-none absolute -inset-px rounded-[inherit] border-2 ring-4" />
      )}
      {char && (
        <span className="absolute" data-slot="input-otp-slot-value">
          {char}
        </span>
      )}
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
