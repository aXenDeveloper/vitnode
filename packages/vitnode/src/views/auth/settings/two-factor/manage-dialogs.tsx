import {
  ArrowsClockwiseIcon,
  ShieldSlashIcon,
} from "@phosphor-icons/react/ssr";
import { useSelector } from "@tanstack/react-form";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import {
  AutoForm,
  AutoFormSubmitButton,
  setFormFieldError,
} from "@/components/form/auto-form";
import { AutoFormInput } from "@/components/form/fields/input";
import { DialogSteps, StepText } from "@/components/step-transition";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { DialogCancel, DialogContent } from "@/components/ui/dialog";
import { useFormApi } from "@/components/ui/form";
import { lineIcon } from "@/lib/line-icon";

import type { MfaCodeKind } from "../../mfa-code/mfa-code";
import type { TwoFactorActions } from "./two-factor-content";

import { AuthCard } from "../../auth-card";
import { AuthDialogHeader } from "../../auth-dialog-header";
import { mfaCodeSchema, useRetryTimeFormat } from "../../mfa-code/mfa-code";
import {
  AuthenticatorCodeInput,
  MfaCodeInput,
  MfaCodeKindToggle,
} from "../../mfa-code/mfa-code-fields";
import { RecoveryCodeActions, RecoveryCodes } from "./recovery-codes";

const ArrowsClockwiseLineIcon = lineIcon(ArrowsClockwiseIcon);

/** Waits out a submit: the code being checked must not be emptied. */
const CodeKindToggle = ({
  kind,
  onChange,
}: {
  kind: MfaCodeKind;
  onChange: (kind: MfaCodeKind) => void;
}) => {
  const t = useTranslations("core.auth.settings.two_factor.disable");
  const { form } = useFormApi();
  const pending = useSelector(form.store, state => state.isSubmitting);

  return (
    <MfaCodeKindToggle
      disabled={pending}
      kind={kind}
      onChange={next => {
        form.resetField("code");
        onChange(next);
      }}
    >
      {kind === "totp" ? t("use_recovery") : t("use_app")}
    </MfaCodeKindToggle>
  );
};

/**
 * Turning two-factor sign-in off: the current password (when the account has
 * one) and an authenticator or recovery code.
 */
export const TwoFactorDisableDialogContent = ({
  hasPassword,
  onDisable,
  onDone,
}: {
  hasPassword: boolean;
  onDisable: TwoFactorActions["disable"];
  /** Closes the dialog and refreshes the status: it is off, or has to stay on. */
  onDone: () => Promise<void>;
}) => {
  const t = useTranslations("core.auth.settings.two_factor.disable");
  const tSetup = useTranslations("core.auth.settings.two_factor.setup");
  const tErrors = useTranslations("core.global.errors");
  const formatRetryTime = useRetryTimeFormat();
  const [needsSignIn, setNeedsSignIn] = React.useState(false);
  // `null` until switched, so only a switch moves focus to the code.
  const [chosenKind, setChosenKind] = React.useState<MfaCodeKind | null>(null);
  const kind = chosenKind ?? "totp";
  const formSchema = z.object({
    ...(hasPassword
      ? {
          password: z.string().min(1, tSetup("password_required")).default(""),
        }
      : {}),
    code: mfaCodeSchema(
      kind,
      t(kind === "totp" ? "code_invalid" : "recovery_code_invalid"),
    ),
  });

  return (
    <DialogContent framed>
      <AutoForm
        disableBeforeUnload
        fields={[
          ...(hasPassword
            ? [
                {
                  id: "password",
                  component: props => (
                    <AutoFormInput
                      {...props}
                      autoComplete="current-password"
                      label={tSetup("password")}
                      type="password"
                    />
                  ),
                },
              ]
            : []),
          {
            id: "code",
            component: props => (
              <MfaCodeInput
                {...props}
                autoFocus={chosenKind !== null}
                kind={kind}
                label={kind === "totp" ? t("code") : t("recovery_code")}
                submitOnComplete={!hasPassword}
              />
            ),
          },
        ]}
        formSchema={formSchema}
        layout={({ code, password }) => (
          <AuthCard
            footer={
              <div className="flex flex-wrap items-center justify-around gap-x-3 gap-y-1">
                <DialogCancel />
                <CodeKindToggle kind={kind} onChange={setChosenKind} />
              </div>
            }
            form={
              <>
                <AuthDialogHeader
                  description={t("desc")}
                  icon={ShieldSlashIcon}
                  title={t("title")}
                />
                {needsSignIn ? (
                  <Alert role="alert" variant="destructive">
                    <AlertTitle>{tSetup("reauthentication.title")}</AlertTitle>
                    <AlertDescription>
                      {tSetup("reauthentication.desc")}
                    </AlertDescription>
                  </Alert>
                ) : null}

                {password}
                {code}
                <AutoFormSubmitButton className="w-full" variant="destructive">
                  <ShieldSlashIcon aria-hidden weight="duotone" />
                  {t("submit")}
                </AutoFormSubmitButton>
              </>
            }
          />
        )}
        mode="onSubmit"
        onSubmit={async (values, form) => {
          const password =
            "password" in values && typeof values.password === "string"
              ? values.password
              : undefined;
          const result = await onDisable({ code: values.code, password });

          if (result.ok) {
            await onDone();
            toast.success(t("success.title"), {
              description: t("success.desc"),
            });

            return;
          }
          if (result.error === "invalid_password") {
            setFormFieldError(form, "password", tSetup("password_invalid"));

            return;
          }
          if (result.error === "too_many_attempts") {
            setFormFieldError(form, "password", tSetup("password_locked"));

            return;
          }
          if (result.error === "mfa_invalid") {
            setFormFieldError(form, "code", t("code_wrong"));

            return;
          }
          if (result.error === "mfa_locked") {
            setFormFieldError(
              form,
              "code",
              t("locked", {
                time: formatRetryTime(result.retryAt),
              }),
            );

            return;
          }
          if (result.error === "reauthentication_required") {
            setNeedsSignIn(true);

            return;
          }
          if (result.error === "required") {
            await onDone();
            toast.error(t("required.title"), {
              description: t("required.desc"),
            });

            return;
          }
          toast.error(tErrors("title"), {
            description: tErrors("internal_server_error"),
          });
        }}
      />
    </DialogContent>
  );
};

/** New recovery codes, confirmed with an authenticator code. */
export const RecoveryCodesDialogContent = ({
  onClose,
  onRegenerate,
  onRegenerated,
}: {
  onClose: () => void;
  onRegenerate: TwoFactorActions["regenerate"];
  onRegenerated: () => Promise<void>;
}) => {
  const t = useTranslations("core.auth.settings.two_factor.regenerate");
  const tErrors = useTranslations("core.global.errors");
  const formatRetryTime = useRetryTimeFormat();
  const [codes, setCodes] = React.useState<null | string[]>(null);

  return (
    <DialogContent framed>
      <DialogSteps
        footer={
          codes ? <RecoveryCodeActions codes={codes} /> : <DialogCancel />
        }
        header={
          <AuthDialogHeader
            description={
              <StepText>{codes ? t("done_desc") : t("desc")}</StepText>
            }
            icon={ArrowsClockwiseLineIcon}
            title={t("title")}
          />
        }
        step={codes ? "codes" : "confirm"}
      >
        {codes ? (
          <RecoveryCodes codes={codes} onDone={onClose} />
        ) : (
          <AutoForm
            disableBeforeUnload
            fields={[
              {
                id: "code",
                component: props => (
                  <AuthenticatorCodeInput {...props} label={t("code")} />
                ),
              },
            ]}
            formSchema={z.object({
              code: mfaCodeSchema("totp", t("code_invalid")),
            })}
            layout={({ code }) => (
              <>
                {code}
                <AutoFormSubmitButton className="w-full">
                  <ArrowsClockwiseIcon aria-hidden />
                  {t("submit")}
                </AutoFormSubmitButton>
              </>
            )}
            mode="onSubmit"
            onSubmit={async ({ code }, form) => {
              const result = await onRegenerate({ code });

              if (result.ok) {
                setCodes(result.recoveryCodes);
                await onRegenerated();

                return;
              }
              if (result.error === "mfa_invalid") {
                setFormFieldError(form, "code", t("code_wrong"));

                return;
              }
              if (result.error === "mfa_locked") {
                setFormFieldError(
                  form,
                  "code",
                  t("locked", {
                    time: formatRetryTime(result.retryAt),
                  }),
                );

                return;
              }
              toast.error(tErrors("title"), {
                description: tErrors("internal_server_error"),
              });
            }}
          />
        )}
      </DialogSteps>
    </DialogContent>
  );
};
