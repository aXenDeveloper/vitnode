import { ShieldCheckIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { DialogSteps, StepText } from "@/components/step-transition";
import { DialogCancel, DialogContent } from "@/components/ui/dialog";
import { TwoStepSetup } from "@/components/ui/two-step-setup";

import type { TwoFactorActions } from "./two-factor-content";

import { AuthDialogHeader } from "../../auth-dialog-header";
import { RecoveryCodeActions, RecoveryCodes } from "./recovery-codes";
import { SetupScan, type SetupStep, SetupVerification } from "./setup-steps";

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
  const [step, setStep] = React.useState<SetupStep>({ kind: "verify" });

  const description =
    step.kind === "verify"
      ? hasPassword
        ? t("verify.desc_password")
        : t("verify.desc")
      : step.kind === "scan"
        ? t("scan.desc")
        : t("codes_desc");

  return (
    <DialogContent framed>
      <DialogSteps
        footer={
          step.kind === "codes" ? (
            <RecoveryCodeActions codes={step.codes} />
          ) : (
            <DialogCancel />
          )
        }
        header={
          <>
            <AuthDialogHeader
              description={<StepText>{description}</StepText>}
              icon={ShieldCheckIcon}
              title={
                <StepText>
                  {step.kind === "codes" ? t("codes_title") : t("title")}
                </StepText>
              }
            />
            {step.kind !== "codes" ? (
              <TwoStepSetup
                completedLabel={t("progress.complete")}
                label={t("progress.label")}
                step={step.kind === "verify" ? 1 : 2}
                steps={[t("progress.verify"), t("progress.connect")]}
              />
            ) : null}
          </>
        }
        step={step.kind}
      >
        {step.kind === "verify" ? (
          <SetupVerification
            autoFocus
            hasPassword={hasPassword}
            onSetup={actions.setup}
            onStarted={({ secret, uri }) => {
              setStep({ kind: "scan", secret, uri });
            }}
          />
        ) : null}
        {step.kind === "scan" ? (
          <SetupScan
            onEnable={actions.enable}
            onEnabled={codes => {
              setStep({ codes, kind: "codes" });
              void onEnabled();
            }}
            onExpired={() => {
              setStep({ kind: "verify" });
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
      </DialogSteps>
    </DialogContent>
  );
};
