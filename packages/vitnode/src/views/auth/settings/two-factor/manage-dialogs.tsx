import { RefreshCwIcon, ShieldOffIcon } from "lucide-react";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import { AutoForm, setFormFieldError } from "@/components/form/auto-form";
import { AutoFormInput } from "@/components/form/fields/input";
import { AutoFormInputOTP } from "@/components/form/fields/input-otp";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { REGEXP_ONLY_DIGITS } from "@/components/ui/input-otp";

import type { TwoFactorActions } from "./two-factor-content";

import { RecoveryCodes } from "./recovery-codes";

const MFA_CODE = /^(?:\d{6}|[A-Za-z2-7]{5}[\s-]?[A-Za-z2-7]{5})$/;

/**
 * Turning two-factor sign-in off: the current password (when the account has
 * one) and an authenticator or recovery code.
 */
export const TwoFactorDisableDialogContent = ({
  hasPassword,
  onDisable,
  onDisabled,
}: {
  hasPassword: boolean;
  onDisable: TwoFactorActions["disable"];
  onDisabled: () => Promise<void>;
}) => {
  const t = useTranslations("core.auth.settings.two_factor.disable");
  const tSetup = useTranslations("core.auth.settings.two_factor.setup");
  const tErrors = useTranslations("core.global.errors");
  const [needsSignIn, setNeedsSignIn] = React.useState(false);
  const formSchema = z.object({
    ...(hasPassword
      ? {
          password: z.string().min(1, tSetup("password_required")).default(""),
        }
      : {}),
    code: z
      .string()
      .trim()
      .regex(MFA_CODE, { message: t("code_invalid") })
      .default(""),
  });

  return (
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{t("title")}</DialogTitle>
        <DialogDescription className="leading-relaxed text-pretty">
          {t("desc")}
        </DialogDescription>
      </DialogHeader>
      {needsSignIn ? (
        <Alert role="alert" variant="destructive">
          <AlertTitle>{tSetup("reauthentication.title")}</AlertTitle>
          <AlertDescription>{tSetup("reauthentication.desc")}</AlertDescription>
        </Alert>
      ) : null}
      <AutoForm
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
              <AutoFormInput
                {...props}
                autoCapitalize="none"
                autoComplete="one-time-code"
                description={t("code_desc")}
                label={t("code")}
                spellCheck={false}
              />
            ),
          },
        ]}
        formSchema={formSchema}
        onSubmit={async (values, form) => {
          const password =
            "password" in values && typeof values.password === "string"
              ? values.password
              : undefined;
          const result = await onDisable({ code: values.code, password });

          if (result.ok) {
            await onDisabled();
            toast.success(t("success.title"), {
              description: t("success.desc"),
            });

            return;
          }
          if (result.error === "invalid_password") {
            setFormFieldError(form, "password", tSetup("password_invalid"));

            return;
          }
          if (result.error === "mfa_invalid") {
            setFormFieldError(form, "code", t("code_wrong"));

            return;
          }
          if (result.error === "reauthentication_required") {
            setNeedsSignIn(true);

            return;
          }
          toast.error(tErrors("title"), {
            description: tErrors("internal_server_error"),
          });
        }}
        submitButtonProps={{
          className: "w-full",
          variant: "destructive",
          children: (
            <>
              <ShieldOffIcon aria-hidden="true" />
              {t("submit")}
            </>
          ),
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
  const [codes, setCodes] = React.useState<null | string[]>(null);

  return (
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{t("title")}</DialogTitle>
        <DialogDescription className="leading-relaxed text-pretty">
          {codes ? t("done_desc") : t("desc")}
        </DialogDescription>
      </DialogHeader>
      {codes ? (
        <RecoveryCodes codes={codes} onDone={onClose} />
      ) : (
        <AutoForm
          fields={[
            {
              id: "code",
              component: props => (
                <AutoFormInputOTP
                  {...props}
                  autoComplete="one-time-code"
                  containerClassName="justify-center"
                  inputMode="numeric"
                  label={t("code")}
                  maxLength={6}
                  pattern={REGEXP_ONLY_DIGITS}
                />
              ),
            },
          ]}
          formSchema={z.object({
            code: z
              .string()
              .regex(/^\d{6}$/, { message: t("code_invalid") })
              .default(""),
          })}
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
            toast.error(tErrors("title"), {
              description: tErrors("internal_server_error"),
            });
          }}
          submitButtonProps={{
            className: "w-full",
            children: (
              <>
                <RefreshCwIcon aria-hidden="true" />
                {t("submit")}
              </>
            ),
          }}
        />
      )}
    </DialogContent>
  );
};
