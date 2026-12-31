import { ArrowLeftIcon, ShieldCheckIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";

import { AutoForm } from "@/components/form/auto-form";
import { GlidingStepText } from "@/components/step-transition";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertReveal } from "@/components/ui/alert-reveal";
import { useFormApi } from "@/components/ui/form";

import type { MfaCodeKind } from "../../mfa-code/mfa-code";
import type {
  MfaChallenge,
  MfaCodeRejection,
  MfaCodeSubmit,
  MfaRotation,
} from "./schema";

import { AuthCard, AuthCardHeading } from "../../auth-card";
import { AuthStep } from "../../auth-step";
import { mfaCodeSchema, useRetryTimeFormat } from "../../mfa-code/mfa-code";
import {
  MfaCodeInput,
  MfaCodeKindToggle,
} from "../../mfa-code/mfa-code-fields";

const LINK_BUTTON =
  "text-primary inline-flex min-h-8 pointer-coarse:min-h-11 cursor-pointer items-center gap-1.5 font-medium underline-offset-4 hover:underline rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

const createCodeSchema = (kind: MfaCodeKind, message: string) =>
  z.object({ code: mfaCodeSchema(kind, message) });

type CodeSchema = ReturnType<typeof createCodeSchema>;

/** Lets the toggle, which can sit outside the form, empty the code field. */
const CodeReset = ({ ref }: { ref: React.Ref<() => void> }) => {
  const { form } = useFormApi();
  React.useImperativeHandle(
    ref,
    () => () => {
      form.resetField("code");
    },
    [form],
  );

  return null;
};

/** An authenticator or recovery code, shown in place of the sign-in form. */
export const MfaCodeStep = ({
  challenge,
  onCancel,
  onRotationRequired,
  onSubmit,
}: {
  challenge: MfaChallenge;
  /** Back to the first step; the challenge is dropped. */
  onCancel: () => void;
  /** Resolves once the next step shows; `false` when it couldn't be loaded. */
  onRotationRequired?: (rotation: MfaRotation) => Promise<boolean>;
  onSubmit: MfaCodeSubmit;
}) => {
  const t = useTranslations("core.auth.sign_in.mfa");
  const tErrors = useTranslations("core.global.errors");
  const [kind, setKind] = React.useState<MfaCodeKind>("totp");
  const formatRetryTime = useRetryTimeFormat();
  const [rejection, setRejection] = React.useState<MfaCodeRejection | null>(
    null,
  );
  const [attempts, setAttempts] = React.useState(0);
  const [isChecking, setIsChecking] = React.useState(false);
  const resetCodeRef = React.useRef<() => void>(null);
  const canUseRecovery = challenge.methods.includes("recovery");
  const totpDescription = canUseRecovery ? t("desc") : t("desc_current_app");
  const description = kind === "totp" ? totpDescription : t("recovery.desc");
  const formSchema = createCodeSchema(
    kind,
    t(kind === "totp" ? "code.invalid" : "recovery.invalid"),
  );

  const submit: AutoFormOnSubmit<CodeSchema> = async ({ code }, form) => {
    const answer = await onSubmit(challenge, code);
    if ("rotation" in answer && (await onRotationRequired?.(answer.rotation))) {
      return;
    }
    const result =
      "rotation" in answer ? ({ failure: "server_error" } as const) : answer;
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
      // Typing the code again is the only way to retry it.
      if (kind === "totp") form.reset();
      toast.error(tErrors("title"), {
        description: tErrors("internal_server_error"),
      });

      return;
    }

    setRejection(result);
    setAttempts(current => current + 1);
    form.reset();
  };

  const recoveryToggle = canUseRecovery ? (
    <MfaCodeKindToggle
      disabled={isChecking}
      kind={kind}
      onChange={next => {
        resetCodeRef.current?.();
        setRejection(null);
        setKind(next);
      }}
    >
      {kind === "totp" ? t("use_recovery") : t("use_totp")}
    </MfaCodeKindToggle>
  ) : null;

  const back = (
    <button className={LINK_BUTTON} onClick={onCancel} type="button">
      <ArrowLeftIcon aria-hidden="true" className="size-4 rtl:rotate-180" />
      {t("back")}
    </button>
  );
  const actions = (
    <div className="flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
      {back}
      {recoveryToggle}
    </div>
  );

  const content = (
    <AuthStep>
      <AuthCardHeading
        description={<GlidingStepText>{description}</GlidingStepText>}
        icon={ShieldCheckIcon}
        title={t("title")}
      />

      <div>
        <AlertReveal className="pb-6" shakeKey={attempts}>
          {rejection ? (
            <Alert variant="destructive">
              <AlertTitle>{t(`errors.${rejection.failure}.title`)}</AlertTitle>
              <AlertDescription>
                {rejection.failure === "locked"
                  ? t(
                      canUseRecovery
                        ? "errors.locked.desc"
                        : "errors.locked.desc_no_recovery",
                      {
                        time: formatRetryTime(rejection.retryAt),
                      },
                    )
                  : t(`errors.${rejection.failure}.desc`)}
              </AlertDescription>
            </Alert>
          ) : null}
        </AlertReveal>

        <AutoForm
          fields={[
            {
              id: "code",
              component: props => (
                <MfaCodeInput
                  {...props}
                  autoFocus
                  kind={kind}
                  label={t(kind === "totp" ? "code.label" : "recovery.label")}
                  submitLabel={t("submit")}
                />
              ),
            },
          ]}
          formSchema={formSchema}
          layout={({ code }) => <>{code}</>}
          mode="onSubmit"
          onSubmit={async (...args) => {
            setIsChecking(true);
            try {
              await submit(...args);
            } finally {
              setIsChecking(false);
            }
          }}
        >
          <CodeReset ref={resetCodeRef} />
        </AutoForm>
      </div>
    </AuthStep>
  );

  return <AuthCard footer={actions} form={content} />;
};
