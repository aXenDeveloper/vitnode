import {
  ArrowClockwiseIcon,
  EnvelopeSimpleIcon,
  EnvelopeSimpleOpenIcon,
  SignInIcon,
} from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { StepSwap } from "@/components/step-transition";
import { Button, buttonVariants } from "@/components/ui/button";

import type { ConfirmEmailMutationResult, ConfirmEmailSubmit } from "./schema";

import { AuthCard, AuthCardHeading } from "../auth-card";
import { AUTH_HREF } from "../auth-link";
import { BackToSignIn } from "./verify-email-content";

export type { ConfirmEmailSubmit };

type ConfirmState = Exclude<ConfirmEmailMutationResult, { kind: "error" }>;

const ConfirmResult = ({
  resendHref,
  signInHref,
  state,
}: {
  resendHref: string;
  signInHref: string;
  state: ConfirmState;
}) => {
  const t = useTranslations("core.auth.verify_email");
  const invalid = state.kind === "invalid_token";

  return (
    <AuthCard
      footer={
        <Link
          className={buttonVariants({ size: "sm", variant: "link" })}
          replace
          to={invalid ? resendHref : signInHref}
        >
          {invalid ? (
            <ArrowClockwiseIcon aria-hidden weight="duotone" />
          ) : (
            <SignInIcon aria-hidden weight="duotone" />
          )}
          {invalid ? t("invalid.resend") : t("success.sign_in")}
        </Link>
      }
      form={
        <div
          className="flex flex-col items-center gap-3"
          role={invalid ? "alert" : "status"}
        >
          {invalid ? (
            <EnvelopeSimpleIcon
              aria-hidden
              className="text-muted-foreground size-10"
              weight="duotone"
            />
          ) : (
            <EnvelopeSimpleOpenIcon
              aria-hidden
              className="text-success size-10"
              weight="duotone"
            />
          )}
          <AuthCardHeading
            description={
              invalid
                ? t("invalid.desc")
                : t.rich("success.desc", {
                    email: () => (
                      <span className="text-foreground font-medium wrap-anywhere">
                        {state.email}
                      </span>
                    ),
                  })
            }
            title={invalid ? t("invalid.title") : t("success.title")}
          />
        </div>
      }
    />
  );
};

export const ConfirmEmailContent = ({
  onConfirm,
  resendHref = AUTH_HREF.verifyEmail,
  signInHref = AUTH_HREF.signIn,
}: {
  onConfirm: ConfirmEmailSubmit;
  resendHref?: string;
  signInHref?: string;
}) => {
  const t = useTranslations("core.auth.verify_email");
  const tErrors = useTranslations("core.global.errors");
  const [state, setState] = React.useState<ConfirmState | null>(null);
  const [isPending, setIsPending] = React.useState(false);

  const onClick = async () => {
    setIsPending(true);

    try {
      const result = await onConfirm();

      if (result.kind === "error") {
        toast.error(tErrors("title"), {
          description: tErrors("internal_server_error"),
        });

        return;
      }

      setState(result);
    } finally {
      setIsPending(false);
    }
  };

  return (
    <StepSwap step={state?.kind ?? "confirm"}>
      {state ? (
        <ConfirmResult
          resendHref={resendHref}
          signInHref={signInHref}
          state={state}
        />
      ) : (
        <AuthCard
          description={t("confirm.desc")}
          footer={<BackToSignIn to={signInHref} />}
          form={
            <Button
              className="w-full"
              isLoading={isPending}
              onClick={onClick}
              type="button"
            >
              <EnvelopeSimpleOpenIcon aria-hidden weight="duotone" />
              {t("confirm.submit")}
            </Button>
          }
          icon={EnvelopeSimpleOpenIcon}
          title={t("title")}
        />
      )}
    </StepSwap>
  );
};
