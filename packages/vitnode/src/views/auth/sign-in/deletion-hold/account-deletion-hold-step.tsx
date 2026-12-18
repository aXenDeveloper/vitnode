import {
  ArrowCounterClockwiseIcon,
  ArrowLeftIcon,
  CalendarDotsIcon,
  ClockCountdownIcon,
} from "@phosphor-icons/react/ssr";
import React from "react";
import { toast } from "sonner";
import { useFormatter, useNow, useTranslations } from "use-intl";

import { StepSwap } from "@/components/step-transition";
import { Button } from "@/components/ui/button";

import type { CancelDeletionSignInSubmit, HeldSignIn } from "./schema";

import { AuthCard, AuthCardHeading, AuthFrame } from "../../auth-card";
import { DeletionCountdown } from "../../deletion-countdown";

const DAY_MS = 86_400_000;

const Countdown = ({ scheduledAt }: { scheduledAt: Date }) => {
  const t = useTranslations("core.auth.sign_in.deletion_hold");
  const format = useFormatter();
  const now = useNow();
  const daysLeft = Math.max(
    0,
    Math.round((scheduledAt.getTime() - now.getTime()) / DAY_MS),
  );

  return (
    <DeletionCountdown
      caption={t.rich("deleted_on", {
        date: () => (
          <time dateTime={scheduledAt.toISOString()}>
            {format.dateTime(scheduledAt, { dateStyle: "long" })}
          </time>
        ),
      })}
      days={daysLeft}
      label={t("days_left", { count: daysLeft })}
    />
  );
};

/** Signing in only resumes after the member explicitly cancels deletion. */
export const AccountDeletionHoldStep = ({
  hold,
  onBack,
  onConfirm,
}: {
  hold: HeldSignIn;
  onBack: () => void;
  onConfirm: CancelDeletionSignInSubmit;
}) => {
  const t = useTranslations("core.auth.sign_in.deletion_hold");
  const tErrors = useTranslations("core.global.errors");
  const [isPending, setIsPending] = React.useState(false);
  const [isExpired, setIsExpired] = React.useState(false);

  const panel = React.useRef<HTMLDivElement>(null);

  React.useLayoutEffect(() => {
    // The sign-in form can leave the viewport below this shorter step.
    panel.current?.focus({ preventScroll: true });
    if (window.scrollY) window.scrollTo({ behavior: "instant", top: 0 });
  }, [isExpired]);

  const onClick = async () => {
    setIsPending(true);

    try {
      const failure = await onConfirm(hold);

      if (!failure) {
        toast.success(t("success.title"), {
          description: t("success.desc"),
        });

        return;
      }

      if (failure === "invalid_hold") {
        setIsExpired(true);

        return;
      }

      toast.error(tErrors("title"), {
        description: tErrors("internal_server_error"),
      });
    } finally {
      setIsPending(false);
    }
  };

  return (
    <AuthFrame>
      <div
        className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 ease-fluid outline-none motion-safe:duration-200"
        ref={panel}
        tabIndex={-1}
      >
        <StepSwap step={isExpired ? "expired" : "confirm"}>
          <AuthCard
            footer={
              <Button
                disabled={isPending}
                onClick={onBack}
                size="sm"
                type="button"
                variant="link"
              >
                <ArrowLeftIcon
                  aria-hidden
                  className="rtl:rotate-180"
                  weight="duotone"
                />
                {isExpired ? t("back") : t("keep")}
              </Button>
            }
            form={
              <>
                <div
                  className="flex flex-col items-center gap-3 text-center"
                  role={isExpired ? "alert" : undefined}
                >
                  {isExpired ? (
                    <ClockCountdownIcon
                      aria-hidden
                      className="text-muted-foreground size-10"
                      weight="duotone"
                    />
                  ) : (
                    <CalendarDotsIcon
                      aria-hidden
                      className="text-destructive size-10"
                      weight="duotone"
                    />
                  )}
                  <AuthCardHeading
                    description={isExpired ? t("expired.desc") : t("desc")}
                    title={isExpired ? t("expired.title") : t("title")}
                  />
                </div>

                {isExpired ? null : (
                  <>
                    <Countdown scheduledAt={hold.scheduledAt} />
                    <Button
                      className="h-auto min-h-9 w-full whitespace-normal"
                      isLoading={isPending}
                      onClick={onClick}
                      type="button"
                    >
                      <ArrowCounterClockwiseIcon aria-hidden weight="duotone" />
                      {t("confirm")}
                    </Button>
                  </>
                )}
              </>
            }
          />
        </StepSwap>
      </div>
    </AuthFrame>
  );
};
