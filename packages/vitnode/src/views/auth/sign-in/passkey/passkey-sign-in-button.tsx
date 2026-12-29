import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { PasskeySignIn } from "@/components/ui/passkey-sign-in";

import { LastUsedBadge } from "../../last-used-badge";
import { usePasskeySupport } from "../../passkeys/webauthn";

export type PasskeySignInFeedback =
  | "cancelled"
  | "email_not_verified"
  | "expired"
  | "failed"
  | "not_staff"
  | "rejected"
  | "server_error"
  | "unavailable"
  | "unsupported";

export type PasskeySignInSubmit = () => Promise<
  PasskeySignInFeedback | undefined
>;

export const PasskeySignInButton = ({
  isLastUsed = false,
  onSignIn,
}: {
  isLastUsed?: boolean;
  onSignIn: PasskeySignInSubmit;
}) => {
  const t = useTranslations("core.auth.sign_in.passkey");
  const tErrors = useTranslations("core.global.errors");
  const isSupported = usePasskeySupport();
  const lastUsedBadgeId = React.useId();

  const showFeedback = (feedback: PasskeySignInFeedback) => {
    if (feedback === "cancelled") {
      toast.info(t("cancelled.title"), {
        description: t("cancelled.desc"),
      });

      return;
    }

    if (feedback === "server_error") {
      toast.error(tErrors("title"), {
        description: tErrors("internal_server_error"),
      });

      return;
    }

    toast.error(t(`errors.${feedback}.title`), {
      description: t(`errors.${feedback}.desc`),
    });
  };

  const signIn = async () => {
    try {
      const feedback = await onSignIn();
      if (feedback) showFeedback(feedback);
    } catch {
      showFeedback("server_error");
    }
  };

  return (
    <div className={cn("relative", isLastUsed && "mt-1")}>
      <PasskeySignIn
        aria-describedby={isLastUsed ? lastUsedBadgeId : undefined}
        isSupported={isSupported}
        label={t("action")}
        onSignIn={signIn}
        unsupportedHint={t("unsupported_hint")}
      />
      {isLastUsed ? <LastUsedBadge id={lastUsedBadgeId} /> : null}
    </div>
  );
};
