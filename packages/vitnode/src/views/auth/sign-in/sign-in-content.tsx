import type { routeMiddlewareSchema } from "@vitnode/api/modules/middleware/middleware.schema";
import type { z } from "zod";

import { SignInIcon } from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import { useTranslations } from "use-intl";

import { StepSwap } from "@/components/step-transition";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { lineIcon } from "@/lib/line-icon";

import { AuthCard, AuthFrame } from "../auth-card";
import { AUTH_HREF } from "../auth-link";
import { PasswordResetSteps } from "../password-reset/form/password-reset-steps";
import {
  type PasswordResetSubmit,
  usePasswordReset,
} from "../password-reset/form/use-password-reset-form";
import {
  SignInFormContent,
  type SignInSubmit,
} from "./form/sign-in-form-content";

const SignInLineIcon = lineIcon(SignInIcon);

export const SignInContent = ({
  accountHold,
  captcha,
  mfa,
  onSignIn,
  onRequestReset,
  isUnavailable = false,
  passkey,
  showSignUp = true,
  signUpHref = AUTH_HREF.signUp,
  sso,
}: {
  /** Replaces the form for a member on hold, like `mfa` for a second factor. */
  accountHold?: React.ReactNode;
  captcha?: z.infer<typeof routeMiddlewareSchema>["captcha"];
  isUnavailable?: boolean;
  mfa?: React.ReactNode;
  onRequestReset?: PasswordResetSubmit;
  onSignIn?: SignInSubmit;
  passkey?: React.ReactNode;
  showSignUp?: boolean;
  signUpHref?: string;
  sso?: React.ReactNode;
}) => {
  const t = useTranslations("core.auth.sign_in");
  const tGlobal = useTranslations("core.global");

  const reset = usePasswordReset({ captcha, onRequestReset });
  const step = accountHold ? "account_hold" : mfa ? "mfa" : reset.step.kind;

  return (
    <AuthFrame>
      <StepSwap direction={step === "idle" ? "back" : "forward"} step={step}>
        {accountHold ??
          mfa ??
          (reset.step.kind !== "idle" ? (
            <PasswordResetSteps captcha={captcha} reset={reset} />
          ) : (
            <AuthCard
              alternatives={
                sso || passkey ? (
                  <>
                    {sso}
                    {passkey}
                  </>
                ) : undefined
              }
              description={t("desc")}
              footer={
                showSignUp
                  ? t.rich("do_not_have_account", {
                      link: text => (
                        <Link
                          className="text-foreground decoration-primary relative font-semibold underline underline-offset-4 hover:decoration-2 pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-3.5"
                          to={signUpHref}
                        >
                          {text}
                        </Link>
                      ),
                    })
                  : undefined
              }
              form={
                onSignIn ? (
                  <SignInFormContent onSignIn={onSignIn} reset={reset} />
                ) : undefined
              }
              icon={SignInLineIcon}
              notice={
                isUnavailable ? (
                  <Alert>
                    <AlertTitle>{t("unavailable.title")}</AlertTitle>
                    <AlertDescription>{t("unavailable.desc")}</AlertDescription>
                  </Alert>
                ) : undefined
              }
              title={tGlobal("login")}
            />
          ))}
      </StepSwap>
    </AuthFrame>
  );
};
