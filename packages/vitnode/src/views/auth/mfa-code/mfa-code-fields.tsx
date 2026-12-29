import { ShieldCheckIcon } from "@phosphor-icons/react/ssr";
import { useSelector } from "@tanstack/react-form";
import React from "react";

import { AutoFormSubmitButton } from "@/components/form/auto-form";
import { AutoFormInput } from "@/components/form/fields/input";
import { AutoFormInputOTP } from "@/components/form/fields/input-otp";
import { StepSwap } from "@/components/step-transition";
import { ActionSwapText } from "@/components/ui/action-swap";
import { useFormApi } from "@/components/ui/form";
import { REGEXP_ONLY_DIGITS } from "@/components/ui/input-otp";

import type { MfaCodeKind } from "./mfa-code";

type AuthenticatorCodeInputProps = Omit<
  React.ComponentProps<typeof AutoFormInputOTP>,
  "onComplete"
> & {
  /**
   * Submits the form once the last digit is in. Turn it off when the form asks
   * for more than the code. Defaults to `true`.
   */
  submitOnComplete?: boolean;
};

/** Six digits from an authenticator app; the last one submits the form. */
export const AuthenticatorCodeInput = ({
  submitOnComplete = true,
  ...props
}: AuthenticatorCodeInputProps) => {
  const { form } = useFormApi();

  return (
    <AutoFormInputOTP
      autoComplete="one-time-code"
      containerClassName="justify-center"
      inputMode="numeric"
      maxLength={6}
      onComplete={() => {
        if (submitOnComplete && !form.state.isSubmitting) {
          void form.handleSubmit({});
        }
      }}
      pattern={REGEXP_ONLY_DIGITS}
      {...props}
    />
  );
};

/** Locks while its code is checked, and takes focus back once emptied. */
const LockingCodeInput = (props: AuthenticatorCodeInputProps) => {
  const { form } = useFormApi();
  const isSubmitting = useSelector(form.store, state => state.isSubmitting);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const wasSubmitting = React.useRef(false);
  const isEmpty = !props.field.value;

  // The field is locked while the code is checked, which drops its focus. A
  // refused code is emptied; an accepted one stays, and focus moves on.
  React.useEffect(() => {
    if (wasSubmitting.current && !isSubmitting && isEmpty) {
      inputRef.current?.focus();
    }
    wasSubmitting.current = isSubmitting;
  }, [isEmpty, isSubmitting]);

  return (
    <AuthenticatorCodeInput
      {...props}
      isVerifying={isSubmitting}
      ref={inputRef}
    />
  );
};

/** An authenticator or recovery code field that slides to the other kind. */
export const MfaCodeInput = ({
  autoFocus,
  kind,
  label,
  submitLabel,
  ...props
}: Pick<
  AuthenticatorCodeInputProps,
  "autoFocus" | "field" | "label" | "otherProps" | "submitOnComplete"
> & {
  kind: MfaCodeKind;
  /**
   * For a form that asks for nothing else: a full authenticator code submits
   * by itself, and only a recovery code gets a button, with this label. Reset
   * the form when a code is refused, so the next one can be typed.
   */
  submitLabel?: string;
}) => {
  const CodeInput = submitLabel ? LockingCodeInput : AuthenticatorCodeInput;

  return (
    <StepSwap direction={kind === "totp" ? "back" : "forward"} step={kind}>
      {kind === "totp" ? (
        <div className="flex flex-col gap-3">
          <CodeInput {...props} autoFocus={autoFocus} label={label} />
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-3">
            <AutoFormInput
              {...props}
              autoCapitalize="none"
              autoComplete="off"
              autoCorrect="off"
              autoFocus
              // As tall as the code boxes, so switching doesn't move the field.
              className="h-14"
              label={label}
              placeholder="xxxxx-xxxxx"
              spellCheck={false}
            />
          </div>
          {submitLabel ? (
            <AutoFormSubmitButton className="w-full">
              <ShieldCheckIcon aria-hidden weight="duotone" />
              {submitLabel}
            </AutoFormSubmitButton>
          ) : null}
        </div>
      )}
    </StepSwap>
  );
};

/** Switches {@link MfaCodeInput}; empty the field too, as the kinds don't mix. */
export const MfaCodeKindToggle = ({
  children,
  disabled,
  kind,
  onChange,
}: {
  children: string;
  disabled?: boolean;
  kind: MfaCodeKind;
  onChange: (kind: MfaCodeKind) => void;
}) => (
  <button
    className="group/toggle text-primary focus-visible:ring-ring/50 inline-flex min-h-8 cursor-pointer items-center rounded-sm text-sm font-medium outline-none focus-visible:ring-3 disabled:cursor-default disabled:opacity-60 pointer-coarse:min-h-11"
    disabled={disabled}
    onClick={() => {
      onChange(kind === "totp" ? "recovery" : "totp");
    }}
    type="button"
  >
    <ActionSwapText value={kind}>
      {/* Underlined here: the swap's boxes don't inherit it. */}
      <span className="underline-offset-4 group-hover/toggle:underline">
        {children}
      </span>
    </ActionSwapText>
  </button>
);
