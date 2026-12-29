import { ArrowRightIcon, ShieldCheckIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import {
  AutoForm,
  AutoFormSubmitButton,
  setFormFieldError,
} from "@/components/form/auto-form";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { CurrentPasswordInput } from "@/views/auth/auth-inputs";

import type { AuthenticatorSecret } from "./authenticator-app";
import type { TwoFactorActions } from "./two-factor-content";

import { AuthenticatorKey, FirstCodeForm } from "./authenticator-app";

export type SetupStep =
  | (AuthenticatorSecret & { kind: "scan" })
  | { codes: string[]; kind: "codes" }
  | { kind: "verify" };

export const SetupVerification = ({
  autoFocus,
  disabled,
  submitLabel,
  hasPassword,
  onSetup,
  onStarted,
}: {
  autoFocus?: boolean;
  disabled?: boolean;
  hasPassword: boolean;
  onSetup: TwoFactorActions["setup"];
  onStarted: (step: AuthenticatorSecret) => void;
  submitLabel?: React.ReactNode;
}) => {
  const t = useTranslations("core.auth.settings.two_factor.setup");
  const tErrors = useTranslations("core.global.errors");
  const [needsSignIn, setNeedsSignIn] = React.useState(false);
  const formSchema = z.object({
    ...(hasPassword
      ? { password: z.string().min(1, t("password_required")).default("") }
      : {}),
  });

  return (
    <div className="flex flex-col gap-4">
      {needsSignIn ? (
        <Alert role="alert" variant="destructive">
          <AlertTitle>{t("reauthentication.title")}</AlertTitle>
          <AlertDescription>{t("reauthentication.desc")}</AlertDescription>
        </Alert>
      ) : null}
      <AutoForm
        disableBeforeUnload
        fields={
          hasPassword
            ? [
                {
                  id: "password",
                  component: props => (
                    <CurrentPasswordInput
                      {...props}
                      autoFocus={autoFocus}
                      label={t("password")}
                    />
                  ),
                },
              ]
            : []
        }
        formSchema={formSchema}
        layout={({ password }) => (
          <>
            {password}
            <AutoFormSubmitButton className="w-full" disabled={disabled}>
              {submitLabel ?? (
                <>
                  <ArrowRightIcon aria-hidden />
                  {t("continue")}
                </>
              )}
            </AutoFormSubmitButton>
          </>
        )}
        mode="onSubmit"
        onSubmit={async (values, form) => {
          const password =
            "password" in values && typeof values.password === "string"
              ? values.password
              : undefined;
          const result = await onSetup({ password });

          if (result.ok) {
            onStarted(result);

            return;
          }
          if (result.error === "invalid_password") {
            setFormFieldError(form, "password", t("password_invalid"));

            return;
          }
          if (result.error === "too_many_attempts") {
            setFormFieldError(form, "password", t("password_locked"));

            return;
          }
          if (result.error === "reauthentication_required") {
            setNeedsSignIn(true);

            return;
          }
          const isEnabled = result.error === "already_enabled";
          toast.error(
            isEnabled ? t("already_enabled_title") : tErrors("title"),
            {
              description: isEnabled
                ? t("already_enabled")
                : tErrors("internal_server_error"),
            },
          );
        }}
      />
    </div>
  );
};

export const SetupScan = ({
  disabled,
  standalone = false,
  onEnable,
  onEnabled,
  onExpired,
  secret,
  uri,
}: AuthenticatorSecret & {
  disabled?: boolean;
  onEnable: TwoFactorActions["enable"];
  onEnabled: (codes: string[]) => void;
  /** The secret ran out of time or tries. Go back to where a new one starts. */
  onExpired: () => void;
  standalone?: boolean;
}) => {
  const t = useTranslations("core.auth.settings.two_factor.setup");
  const tErrors = useTranslations("core.global.errors");

  return (
    <div className="flex flex-col gap-4">
      {!standalone ? (
        <ol className="text-muted-foreground flex list-decimal flex-col gap-1 ps-5 text-sm leading-relaxed">
          <li>{t("scan.step_app")}</li>
          <li>{t("scan.step_scan")}</li>
          <li>{t("scan.step_code")}</li>
        </ol>
      ) : null}
      <AuthenticatorKey secret={secret} uri={uri} />
      <FirstCodeForm
        disabled={disabled}
        onSubmit={async code => {
          const result = await onEnable({ code });

          if (result.ok) {
            onEnabled(result.recoveryCodes);

            return;
          }
          if (result.error === "mfa_invalid") return result.error;
          if (result.error === "setup_required") {
            onExpired();
            toast.error(t("expired.title"), { description: t("expired.desc") });

            return;
          }

          toast.error(tErrors("title"), {
            description: tErrors("internal_server_error"),
          });
        }}
        submitLabel={
          <>
            <ShieldCheckIcon aria-hidden="true" weight="duotone" />
            {t("scan.submit")}
          </>
        }
      />
    </div>
  );
};
