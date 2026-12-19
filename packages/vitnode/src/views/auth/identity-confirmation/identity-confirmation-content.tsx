import { KeyIcon, ShieldCheckIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import type { IdentityConfirmationRequest } from "@/lib/fetcher/identity-confirmation";

import {
  AutoForm,
  type AutoFormOnSubmit,
  AutoFormSubmitButton,
  type ItemAutoFormComponentProps,
} from "@/components/form/auto-form";
import { GlidingStepText } from "@/components/step-transition";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertReveal } from "@/components/ui/alert-reveal";
import { Button } from "@/components/ui/button";
import { DialogCancel } from "@/components/ui/dialog";
import { useFormApi } from "@/components/ui/form";

import type { MfaCodeKind } from "../mfa-code/mfa-code";
import type {
  ConfirmIdentityFailure,
  ConfirmIdentityResult,
} from "./identity-confirmation-mutations";

import { AuthCard } from "../auth-card";
import { AuthDialogHeader } from "../auth-dialog-header";
import { mfaCodeSchema, useRetryTimeFormat } from "../mfa-code/mfa-code";
import { MfaCodeInput, MfaCodeKindToggle } from "../mfa-code/mfa-code-fields";
import { usePasskeySupport } from "../passkeys/webauthn";
import {
  confirmIdentityWithCode,
  confirmIdentityWithPasskey,
} from "./identity-confirmation-mutations";

type ShownFailure = Exclude<
  ConfirmIdentityFailure,
  { failure: "cancelled" | "server_error" }
>;

const createCodeSchema = (kind: MfaCodeKind, message: string) =>
  z.object({
    // Not just `code`: the form underneath may have a field of that name, and
    // field names become element ids.
    confirmationCode: mfaCodeSchema(kind, message),
  });

const CodeField = ({
  kind,
  ...props
}: ItemAutoFormComponentProps & { kind: MfaCodeKind }) => {
  const t = useTranslations("core.auth.confirm_identity");
  const { form } = useFormApi();

  return (
    <MfaCodeInput
      {...props}
      autoFocus
      kind={kind}
      label={t(kind === "totp" ? "code.label" : "recovery.label")}
      onComplete={() => {
        if (!form.state.isSubmitting) void form.handleSubmit({});
      }}
    />
  );
};

const CodeKindToggle = ({
  disabled,
  kind,
  onChange,
}: {
  disabled: boolean;
  kind: MfaCodeKind;
  onChange: (kind: MfaCodeKind) => void;
}) => {
  const t = useTranslations("core.auth.confirm_identity");
  const { form } = useFormApi();

  return (
    <MfaCodeKindToggle
      disabled={disabled}
      kind={kind}
      onChange={next => {
        form.resetField("confirmationCode");
        onChange(next);
      }}
    >
      {kind === "totp" ? t("use_recovery") : t("use_totp")}
    </MfaCodeKindToggle>
  );
};

/**
 * The inside of the "Confirm it's you" dialog: an authenticator code, a
 * recovery code or a passkey, for the session that was asked.
 */
export const IdentityConfirmationContent = ({
  methods,
  onConfirmed,
  session,
}: IdentityConfirmationRequest & { onConfirmed: () => void }) => {
  const t = useTranslations("core.auth.confirm_identity");
  const tErrors = useTranslations("core.global.errors");
  const formatRetryTime = useRetryTimeFormat();
  const isPasskeySupported = usePasskeySupport();
  const [kind, setKind] = React.useState<MfaCodeKind>("totp");
  const [failure, setFailure] = React.useState<null | ShownFailure>(null);
  const [attempts, setAttempts] = React.useState(0);
  const [isPasskeyPending, setIsPasskeyPending] = React.useState(false);
  const [isCodePending, setIsCodePending] = React.useState(false);
  const formSchema = React.useMemo(
    () =>
      createCodeSchema(
        kind,
        t(kind === "totp" ? "code.invalid" : "recovery.invalid"),
      ),
    [kind, t],
  );

  const finish = (result: ConfirmIdentityResult) => {
    if (!result) {
      onConfirmed();

      return;
    }
    if (result.failure === "cancelled") return;
    if (result.failure === "server_error") {
      toast.error(tErrors("title"), {
        description: tErrors("internal_server_error"),
      });

      return;
    }

    setFailure(result);
    setAttempts(current => current + 1);
  };

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async (
    { confirmationCode },
    form,
  ) => {
    if (isPasskeyPending) return;
    setIsCodePending(true);
    try {
      const result = await confirmIdentityWithCode(session, confirmationCode);
      finish(result);
      if (result) form.reset();
    } finally {
      setIsCodePending(false);
    }
  };

  const onUsePasskey = async () => {
    setIsPasskeyPending(true);
    try {
      finish(await confirmIdentityWithPasskey(session));
    } finally {
      setIsPasskeyPending(false);
    }
  };

  return (
    <AutoForm
      // A half-typed code is nothing to warn about when leaving.
      disableBeforeUnload
      fields={[
        {
          id: "confirmationCode",
          component: props => <CodeField {...props} kind={kind} />,
        },
      ]}
      formSchema={formSchema}
      layout={({ confirmationCode }) => (
        <AuthCard
          footer={
            <div className="flex flex-wrap items-center justify-around gap-x-3 gap-y-1">
              <DialogCancel />
              {methods.includes("recovery") ? (
                <CodeKindToggle
                  disabled={isCodePending || isPasskeyPending}
                  kind={kind}
                  onChange={next => {
                    setFailure(null);
                    setKind(next);
                  }}
                />
              ) : null}
            </div>
          }
          form={
            <>
              <AuthDialogHeader
                description={
                  <GlidingStepText>
                    {kind === "totp" ? t("desc") : t("recovery.desc")}
                  </GlidingStepText>
                }
                icon={ShieldCheckIcon}
                title={t("title")}
              />
              <div>
                <AlertReveal className="pb-5" shakeKey={attempts}>
                  {failure ? (
                    <Alert variant="destructive">
                      <AlertTitle>
                        {t(`errors.${failure.failure}.title`)}
                      </AlertTitle>
                      <AlertDescription>
                        {failure.failure === "locked"
                          ? t("errors.locked.desc", {
                              time: formatRetryTime(failure.retryAt),
                            })
                          : t(`errors.${failure.failure}.desc`)}
                      </AlertDescription>
                    </Alert>
                  ) : null}
                </AlertReveal>
                <fieldset className="min-w-0" disabled={isPasskeyPending}>
                  {confirmationCode}
                </fieldset>
              </div>
              <div className="flex flex-col gap-3">
                <AutoFormSubmitButton
                  className="w-full"
                  disabled={isPasskeyPending}
                >
                  <ShieldCheckIcon aria-hidden weight="duotone" />
                  {t("submit")}
                </AutoFormSubmitButton>
                {methods.includes("passkey") && isPasskeySupported ? (
                  <Button
                    className="w-full"
                    disabled={isCodePending}
                    isLoading={isPasskeyPending}
                    onClick={onUsePasskey}
                    type="button"
                    variant="outline"
                  >
                    <KeyIcon aria-hidden="true" weight="duotone" />
                    {t("use_passkey")}
                  </Button>
                ) : null}
              </div>
            </>
          }
        />
      )}
      mode="onSubmit"
      onSubmit={onSubmit}
    />
  );
};
