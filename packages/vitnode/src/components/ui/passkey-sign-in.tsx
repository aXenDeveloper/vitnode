import { ArrowRightIcon, FingerprintIcon } from "@phosphor-icons/react/ssr";
import React from "react";

import { Button } from "./button";

/** Labels and browser capabilities for a passkey prompt. */
export interface PasskeySignInProps {
  /** Optional description such as the ID of a last-used badge. */
  "aria-describedby"?: string;
  /** Whether this browser can request a passkey. */
  isSupported: boolean;
  /** Localized action label. */
  label: string;
  /** Start WebAuthn on activation and handle its outcome before resolving. */
  onSignIn: () => Promise<void>;
  /** Explain which other sign-in method to use when WebAuthn is unavailable. */
  unsupportedHint: string;
}

/**
 * Offers a passkey alongside other sign-in methods. Keeps the control busy
 * until the caller finishes the browser prompt and server verification.
 * @example
 * <PasskeySignIn isSupported={supported} label={t("action")} onSignIn={signIn} unsupportedHint={t("unsupported_hint")} />
 */
export const PasskeySignIn = ({
  "aria-describedby": describedBy,
  isSupported,
  label,
  onSignIn,
  unsupportedHint,
}: PasskeySignInProps) => {
  const hintId = React.useId();
  const [isPending, setIsPending] = React.useState(false);

  const requestPasskey = async () => {
    if (!isSupported || isPending) return;

    setIsPending(true);
    try {
      await onSignIn();
    } finally {
      setIsPending(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <Button
        aria-describedby={
          [describedBy, !isSupported && hintId].filter(Boolean).join(" ") ||
          undefined
        }
        className="h-auto min-h-12 w-full px-3 py-2 whitespace-normal"
        disabled={!isSupported}
        isLoading={isPending}
        onClick={requestPasskey}
        type="button"
        variant="outline"
      >
        <span className="bg-muted text-foreground flex size-8 shrink-0 items-center justify-center rounded-full">
          <FingerprintIcon aria-hidden className="size-5" weight="duotone" />
        </span>
        <span className="min-w-0 text-pretty wrap-anywhere">{label}</span>
        <ArrowRightIcon
          aria-hidden
          className="text-muted-foreground rtl:rotate-180"
        />
      </Button>
      {isSupported ? null : (
        <p
          className="text-muted-foreground text-center text-sm leading-relaxed text-pretty"
          id={hintId}
        >
          {unsupportedHint}
        </p>
      )}
    </div>
  );
};
