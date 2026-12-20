import type { routeMiddlewareSchema } from "@vitnode/api/modules/middleware/middleware.schema";
import type { z } from "zod";

import { KeyIcon, LinkIcon, LockIcon } from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

import { AutoForm } from "@/components/form/auto-form";
import { AutoFormInput } from "@/components/form/fields/input";
import { StepSwap } from "@/components/step-transition";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertReveal } from "@/components/ui/alert-reveal";
import { Button } from "@/components/ui/button";
import { InputGroupAddon } from "@/components/ui/input-group";
import { lineIcon } from "@/lib/line-icon";

import type { SSOLinkOffer } from "./schema";

import { AuthCard } from "../../auth-card";
import { AUTH_HREF } from "../../auth-link";
import { AuthStep } from "../../auth-step";
import {
  PasswordResetSteps,
  PasswordResetTrigger,
} from "../../password-reset/form/password-reset-steps";
import {
  type PasswordResetSubmit,
  usePasswordReset,
} from "../../password-reset/form/use-password-reset-form";
import { AuthEmailAddress } from "../../verify-email/verify-email-content";
import { SsoNotice } from "../callback/sso-status";
import { type SSOLinkSubmit, useSSOLinkForm } from "./use-sso-link-form";

const LinkLineIcon = lineIcon(LinkIcon);

export type { SSOLinkSubmit };

const LinkAction = ({
  canReset,
  formSchema,
  offer,
  onSubmit,
  reset,
}: Pick<ReturnType<typeof useSSOLinkForm>, "formSchema" | "onSubmit"> & {
  canReset: boolean;
  offer: SSOLinkOffer;
  reset: ReturnType<typeof usePasswordReset>;
}) => {
  const t = useTranslations("core.auth.sso.link");

  if (!offer.hasPassword) {
    if (!canReset) return null;

    return (
      <Button
        className="w-full"
        isLoading={reset.isSending}
        onClick={() => {
          void reset.start(offer.email);
        }}
        type="button"
      >
        <KeyIcon aria-hidden weight="duotone" />
        {t("no_password.set_password")}
      </Button>
    );
  }

  return (
    <AutoForm
      fields={[
        {
          id: "password",
          component: props => (
            <AutoFormInput
              autoComplete="current-password"
              autoFocus
              label={t("password.label")}
              labelRight={
                canReset ? (
                  <PasswordResetTrigger
                    isSending={reset.isSending}
                    onClick={() => {
                      void reset.start(offer.email);
                    }}
                  >
                    {t("password.reset")}
                  </PasswordResetTrigger>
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
        disabled: reset.isSending,
        className: "w-full",
        children: (
          <>
            <KeyIcon aria-hidden weight="duotone" />
            {t("submit")}
          </>
        ),
      }}
    />
  );
};

export const SSOLinkFormContent = ({
  captcha,
  footer,
  offer,
  onLink,
  onRequestReset,
  providerName,
  showResetPassword = false,
  signInHref = AUTH_HREF.signIn,
}: {
  captcha?: z.infer<typeof routeMiddlewareSchema>["captcha"];
  footer: React.ReactNode;
  offer: SSOLinkOffer;
  onLink: SSOLinkSubmit;
  onRequestReset?: PasswordResetSubmit;
  providerName: () => React.ReactNode;
  showResetPassword?: boolean;
  signInHref?: string;
}) => {
  const t = useTranslations("core.auth.sso.link");
  const { attempts, error, formSchema, onSubmit } = useSSOLinkForm({
    offer,
    onLink,
  });
  const reset = usePasswordReset({ captcha, onRequestReset });
  const canReset = showResetPassword && reset.canRequest;

  if (error === "invalid_token") {
    return (
      <SsoNotice
        description={t("errors.invalid_token.desc")}
        signInHref={signInHref}
        title={t("errors.invalid_token.title")}
      />
    );
  }

  return (
    <StepSwap
      direction={reset.step.kind === "idle" ? "back" : "forward"}
      step={reset.step.kind}
    >
      {reset.step.kind !== "idle" ? (
        <PasswordResetSteps captcha={captcha} reset={reset} />
      ) : (
        <AuthCard
          description={t.rich(
            offer.hasPassword
              ? "desc"
              : canReset
                ? "no_password.desc"
                : "no_password.other_method",
            { provider: providerName },
          )}
          footer={footer}
          form={
            <AuthStep key="link">
              <div>
                <AlertReveal className="pb-6" shakeKey={attempts}>
                  {error ? (
                    <Alert variant="destructive">
                      <AlertTitle>{t(`errors.${error}.title`)}</AlertTitle>
                      <AlertDescription>
                        {t(`errors.${error}.desc`)}
                      </AlertDescription>
                    </Alert>
                  ) : null}
                </AlertReveal>

                <AuthEmailAddress email={offer.email} />
              </div>

              <LinkAction
                canReset={canReset}
                formSchema={formSchema}
                offer={offer}
                onSubmit={onSubmit}
                reset={reset}
              />
            </AuthStep>
          }
          icon={LinkLineIcon}
          title={t.rich("title", { provider: providerName })}
        />
      )}
    </StepSwap>
  );
};
