import { KeyIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";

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
  const [isPending, setIsPending] = React.useState(false);
  const hintId = React.useId();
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

  const onClick = async () => {
    setIsPending(true);

    try {
      const feedback = await onSignIn();
      if (feedback) showFeedback(feedback);
    } finally {
      setIsPending(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className={cn("relative", isLastUsed && "mt-1")}>
        <Button
          aria-describedby={
            [!isSupported && hintId, isLastUsed && lastUsedBadgeId]
              .filter(Boolean)
              .join(" ") || undefined
          }
          className="h-auto min-h-9 w-full py-1.5 whitespace-normal"
          disabled={!isSupported || isPending}
          isLoading={isPending}
          onClick={onClick}
          type="button"
          variant="outline"
        >
          <KeyIcon aria-hidden="true" weight="duotone" />
          {t("action")}
        </Button>
        {isLastUsed ? <LastUsedBadge id={lastUsedBadgeId} /> : null}
      </div>

      {isSupported ? null : (
        <p
          className="text-muted-foreground text-center text-sm leading-relaxed text-pretty"
          id={hintId}
        >
          {t("unsupported_hint")}
        </p>
      )}
    </div>
  );
};
