import { EnvelopeIcon, LockIcon } from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import { useTranslations } from "use-intl";

import { AutoForm } from "@/components/form/auto-form";
import { AutoFormInput } from "@/components/form/fields/input";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertReveal } from "@/components/ui/alert-reveal";
import { useFormApi } from "@/components/ui/form";
import { InputGroupAddon } from "@/components/ui/input-group";

import type { PasswordReset } from "../../password-reset/form/use-password-reset-form";

import { AUTH_HREF } from "../../auth-link";
import { AuthStep } from "../../auth-step";
import { PasswordResetTrigger } from "../../password-reset/form/password-reset-steps";
import { type SignInSubmit, useSignInForm } from "./use-sign-in-form";

export type { SignInSubmit };

const ResetPasswordButton = ({ reset }: { reset: PasswordReset }) => {
  const t = useTranslations("core.auth.sign_in");
  const { form } = useFormApi();

  return (
    <PasswordResetTrigger
      isSending={reset.isSending}
      onClick={() => {
        void reset.start(form.getFieldValue("email"));
      }}
    >
      {t("password.reset")}
    </PasswordResetTrigger>
  );
};

export const SignInFormContent = ({
  reset,
  onSignIn,
  resendVerificationHref = AUTH_HREF.verifyEmail,
}: {
  onSignIn: SignInSubmit;
  resendVerificationHref?: string;
  reset?: PasswordReset;
}) => {
  const t = useTranslations("core.auth.sign_in");
  const { attempts, error, formSchema, onSubmit } = useSignInForm({ onSignIn });

  return (
    <AuthStep className="gap-0" key="sign-in">
      <AlertReveal className="pb-4" shakeKey={attempts}>
        {error ? (
          <Alert
            variant={error === "email_not_verified" ? "default" : "destructive"}
          >
            <AlertTitle>{t(`errors.${error}.title`)}</AlertTitle>
            <AlertDescription>
              <p>{t(`errors.${error}.desc`)}</p>
              {error === "email_not_verified" ? (
                <p>
                  <Link className="font-medium" to={resendVerificationHref}>
                    {t("errors.email_not_verified.resend")}
                  </Link>
                </p>
              ) : null}
            </AlertDescription>
          </Alert>
        ) : null}
      </AlertReveal>

      <AutoForm
        fields={[
          {
            id: "email",
            component: props => (
              <AutoFormInput
                autoComplete="email"
                inputMode="email"
                label={t("email.label")}
                {...props}
              >
                <InputGroupAddon>
                  <EnvelopeIcon aria-hidden weight="duotone" />
                </InputGroupAddon>
              </AutoFormInput>
            ),
          },
          {
            id: "password",
            component: props => (
              <AutoFormInput
                autoComplete="current-password"
                label={t("password.label")}
                labelRight={
                  reset?.canRequest ? (
                    <ResetPasswordButton reset={reset} />
                  ) : undefined
                }
                type="password"
                {...props}
              >
                <InputGroupAddon>
                  <LockIcon aria-hidden weight="duotone" />
                </InputGroupAddon>
              </AutoFormInput>
            ),
          },
        ]}
        formSchema={formSchema}
        onSubmit={onSubmit}
        submitButtonProps={{
          className: "w-full",
          children: t("submit"),
        }}
      />
    </AuthStep>
  );
};
