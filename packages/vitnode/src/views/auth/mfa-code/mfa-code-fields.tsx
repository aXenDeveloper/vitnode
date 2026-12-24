import type React from "react";

import { AutoFormInput } from "@/components/form/fields/input";
import { AutoFormInputOTP } from "@/components/form/fields/input-otp";
import { StepSwap } from "@/components/step-transition";
import { ActionSwapText } from "@/components/ui/action-swap";
import { REGEXP_ONLY_DIGITS } from "@/components/ui/input-otp";

import type { MfaCodeKind } from "./mfa-code";

type AuthenticatorCodeInputProps = React.ComponentProps<
  typeof AutoFormInputOTP
>;

export const AuthenticatorCodeInput = (props: AuthenticatorCodeInputProps) => (
  <AutoFormInputOTP
    autoComplete="one-time-code"
    containerClassName="justify-center"
    inputMode="numeric"
    maxLength={6}
    pattern={REGEXP_ONLY_DIGITS}
    {...props}
  />
);

/** An authenticator or recovery code field that slides to the other kind. */
export const MfaCodeInput = ({
  autoFocus,
  kind,
  label,
  onComplete,
  ...props
}: Pick<
  AuthenticatorCodeInputProps,
  "autoFocus" | "field" | "label" | "onComplete" | "otherProps"
> & { kind: MfaCodeKind }) => (
  <StepSwap direction={kind === "totp" ? "back" : "forward"} step={kind}>
    <div className="flex flex-col gap-3">
      {kind === "totp" ? (
        <AuthenticatorCodeInput
          {...props}
          autoFocus={autoFocus}
          label={label}
          onComplete={onComplete}
        />
      ) : (
        <AutoFormInput
          {...props}
          autoCapitalize="none"
          autoComplete="off"
          autoFocus
          // As tall as the code boxes, so switching moves nothing.
          className="h-14"
          label={label}
          placeholder="xxxxx-xxxxx"
          spellCheck={false}
        />
      )}
    </div>
  </StepSwap>
);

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
