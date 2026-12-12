import { ArrowLeftIcon, ShieldCheckIcon } from "lucide-react";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";

import { AutoForm } from "@/components/form/auto-form";
import { AutoFormInput } from "@/components/form/fields/input";
import { AutoFormInputOTP } from "@/components/form/fields/input-otp";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { REGEXP_ONLY_DIGITS } from "@/components/ui/input-otp";

import type { MfaChallenge, MfaCodeFailure, MfaCodeSubmit } from "./schema";

import { AuthStep } from "../../auth-step";

const LINK_BUTTON =
  "text-primary font-medium underline-offset-4 hover:underline focus-visible:underline outline-none";

const createCodeSchema = ({
  mode,
  required,
}: {
  mode: "recovery" | "totp";
  required: string;
}) =>
  z.object({
    code:
      mode === "totp"
        ? z
            .string()
            .regex(/^\d{6}$/, { message: required })
            .default("")
        : z
            .string()
            .trim()
            .regex(/^[A-Za-z2-7]{5}[\s-]?[A-Za-z2-7]{5}$/, {
              message: required,
            })
            .default(""),
  });

type CodeSchema = ReturnType<typeof createCodeSchema>;

/**
 * The second step of a sign-in: a code from the authenticator app, or a
 * recovery code. Rendered in place of the sign-in form, or inside
 * {@link MfaChallengeDialog} for SSO sign-ins.
 */
export const MfaCodeStep = ({
  challenge,
  inDialog = false,
  onCancel,
  onSubmit,
}: {
  challenge: MfaChallenge;
  /** Renders the heading as the dialog's title and description. */
  inDialog?: boolean;
  /** Back to the first step; the challenge is dropped. */
  onCancel: () => void;
  onSubmit: MfaCodeSubmit;
}) => {
  const t = useTranslations("core.auth.sign_in.mfa");
  const tErrors = useTranslations("core.global.errors");
  const [mode, setMode] = React.useState<"recovery" | "totp">("totp");
  const [failure, setFailure] = React.useState<Exclude<
    MfaCodeFailure,
    "server_error"
  > | null>(null);
  const canUseRecovery = challenge.methods.includes("recovery");
  const description = mode === "totp" ? t("desc") : t("recovery.desc");
  const formSchema = createCodeSchema({
    mode,
    required: mode === "totp" ? t("code.invalid") : t("recovery.invalid"),
  });

  const submit: AutoFormOnSubmit<CodeSchema> = async ({ code }, form) => {
    const result = await onSubmit(challenge, code);
    if (!("failure" in result)) {
      if (result.recoveryCodesLeft !== null) {
        toast.warning(t("recovery_used.title"), {
          description: t("recovery_used.desc", {
            count: result.recoveryCodesLeft,
          }),
        });
      }

      return;
    }

    if (result.failure === "server_error") {
      toast.error(tErrors("title"), {
        description: tErrors("internal_server_error"),
      });

      return;
    }

    setFailure(result.failure);
    form.reset();
  };

  return (
    <AuthStep key="mfa">
      {inDialog ? (
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription className="leading-relaxed text-pretty">
            {description}
          </DialogDescription>
        </DialogHeader>
      ) : (
        <div className="flex flex-col gap-1.5">
          <h2 className="text-lg leading-tight font-semibold text-balance">
            {t("title")}
          </h2>
          <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
            {description}
          </p>
        </div>
      )}

      {failure ? (
        <Alert role="alert" variant="destructive">
          <AlertTitle>{t(`errors.${failure}.title`)}</AlertTitle>
          <AlertDescription>{t(`errors.${failure}.desc`)}</AlertDescription>
        </Alert>
      ) : null}

      <AutoForm
        fields={[
          {
            id: "code",
            component: props =>
              mode === "totp" ? (
                <AutoFormInputOTP
                  autoComplete="one-time-code"
                  autoFocus
                  containerClassName="justify-center"
                  inputMode="numeric"
                  label={t("code.label")}
                  maxLength={6}
                  pattern={REGEXP_ONLY_DIGITS}
                  {...props}
                />
              ) : (
                <AutoFormInput
                  autoCapitalize="none"
                  autoComplete="off"
                  autoFocus
                  label={t("recovery.label")}
                  placeholder="xxxxx-xxxxx"
                  spellCheck={false}
                  {...props}
                />
              ),
          },
        ]}
        formSchema={formSchema}
        key={mode}
        mode="onSubmit"
        onSubmit={submit}
        submitButtonProps={{
          className: "w-full",
          children: (
            <>
              <ShieldCheckIcon aria-hidden="true" />
              {t("submit")}
            </>
          ),
        }}
      />

      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <button className={LINK_BUTTON} onClick={onCancel} type="button">
          <span className="inline-flex items-center gap-1.5">
            <ArrowLeftIcon aria-hidden="true" className="size-4" />
            {t("back")}
          </span>
        </button>
        {canUseRecovery ? (
          <button
            className={LINK_BUTTON}
            onClick={() => {
              setFailure(null);
              setMode(current => (current === "totp" ? "recovery" : "totp"));
            }}
            type="button"
          >
            {mode === "totp" ? t("use_recovery") : t("use_totp")}
          </button>
        ) : null}
      </div>
    </AuthStep>
  );
};
