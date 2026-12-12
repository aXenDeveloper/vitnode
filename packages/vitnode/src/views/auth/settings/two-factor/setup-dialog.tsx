import { ArrowRightIcon, ShieldCheckIcon } from "lucide-react";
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

import { QrCode } from "./qr-code";
import { RecoveryCodes } from "./recovery-codes";

type Step =
  | { codes: string[]; kind: "codes" }
  | { kind: "scan"; secret: string; uri: string }
  | { kind: "verify" };

/** The base32 key in groups of four, for typing it in by hand. */
const groupKey = (secret: string): string =>
  secret.match(/.{1,4}/g)?.join(" ") ?? secret;

const VerifyStep = ({
  hasPassword,
  onSetup,
  onStarted,
}: {
  hasPassword: boolean;
  onSetup: TwoFactorActions["setup"];
  onStarted: (step: { secret: string; uri: string }) => void;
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
        fields={
          hasPassword
            ? [
                {
                  id: "password",
                  component: props => (
                    <AutoFormInput
                      {...props}
                      autoComplete="current-password"
                      autoFocus
                      label={t("password")}
                      type="password"
                    />
                  ),
                },
              ]
            : []
        }
        formSchema={formSchema}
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
          if (result.error === "reauthentication_required") {
            setNeedsSignIn(true);

            return;
          }
          toast.error(tErrors("title"), {
            description:
              result.error === "already_enabled"
                ? t("already_enabled")
                : tErrors("internal_server_error"),
          });
        }}
        submitButtonProps={{
          className: "w-full",
          children: (
            <>
              <ArrowRightIcon aria-hidden="true" />
              {t("continue")}
            </>
          ),
        }}
      />
    </div>
  );
};

const ScanStep = ({
  onEnable,
  onEnabled,
  secret,
  uri,
}: {
  onEnable: TwoFactorActions["enable"];
  onEnabled: (codes: string[]) => void;
  secret: string;
  uri: string;
}) => {
  const t = useTranslations("core.auth.settings.two_factor.setup");
  const tErrors = useTranslations("core.global.errors");

  return (
    <div className="flex flex-col gap-4">
      <ol className="text-muted-foreground flex list-decimal flex-col gap-1 ps-5 text-sm leading-relaxed">
        <li>{t("scan.step_app")}</li>
        <li>{t("scan.step_scan")}</li>
        <li>{t("scan.step_code")}</li>
      </ol>
      <div className="flex flex-col items-center gap-3">
        <QrCode className="size-48" label={t("scan.qr_label")} value={uri} />
        <details className="w-full text-sm">
          <summary className="text-primary cursor-pointer font-medium underline-offset-4 hover:underline">
            {t("scan.manual")}
          </summary>
          <p className="bg-muted text-foreground mt-2 rounded-lg p-3 text-center font-mono tracking-wide break-all select-all">
            {groupKey(secret)}
          </p>
        </details>
      </div>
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
                label={t("scan.code")}
                maxLength={6}
                pattern={REGEXP_ONLY_DIGITS}
              />
            ),
          },
        ]}
        formSchema={z.object({
          code: z
            .string()
            .regex(/^\d{6}$/, { message: t("scan.code_invalid") })
            .default(""),
        })}
        mode="onSubmit"
        onSubmit={async ({ code }, form) => {
          const result = await onEnable({ code });

          if (result.ok) {
            onEnabled(result.recoveryCodes);

            return;
          }
          if (result.error === "mfa_invalid") {
            setFormFieldError(form, "code", t("scan.code_wrong"));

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
              <ShieldCheckIcon aria-hidden="true" />
              {t("scan.submit")}
            </>
          ),
        }}
      />
    </div>
  );
};

/**
 * Setting up an authenticator app: confirm it is the member (password), scan
 * the QR code and confirm a code, then save the recovery codes.
 */
export const TwoFactorSetupDialogContent = ({
  actions,
  hasPassword,
  onClose,
  onEnabled,
}: {
  actions: Pick<TwoFactorActions, "enable" | "setup">;
  hasPassword: boolean;
  onClose: () => void;
  /** Two-factor sign-in turned on; refresh what shows its status. */
  onEnabled: () => Promise<void>;
}) => {
  const t = useTranslations("core.auth.settings.two_factor.setup");
  const [step, setStep] = React.useState<Step>({ kind: "verify" });

  const description =
    step.kind === "verify"
      ? hasPassword
        ? t("verify.desc_password")
        : t("verify.desc")
      : step.kind === "scan"
        ? t("scan.desc")
        : t("codes_desc");

  return (
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>
          {step.kind === "codes" ? t("codes_title") : t("title")}
        </DialogTitle>
        <DialogDescription className="leading-relaxed text-pretty">
          {description}
        </DialogDescription>
      </DialogHeader>

      {step.kind === "verify" ? (
        <VerifyStep
          hasPassword={hasPassword}
          onSetup={actions.setup}
          onStarted={({ secret, uri }) => {
            setStep({ kind: "scan", secret, uri });
          }}
        />
      ) : null}
      {step.kind === "scan" ? (
        <ScanStep
          onEnable={actions.enable}
          onEnabled={codes => {
            setStep({ codes, kind: "codes" });
            void onEnabled();
          }}
          secret={step.secret}
          uri={step.uri}
        />
      ) : null}
      {step.kind === "codes" ? (
        <RecoveryCodes
          codes={step.codes}
          onDone={() => {
            toast.success(t("success.title"), {
              description: t("success.desc"),
            });
            onClose();
          }}
        />
      ) : null}
    </DialogContent>
  );
};
