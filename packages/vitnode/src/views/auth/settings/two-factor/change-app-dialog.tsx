import {
  ArrowRightIcon,
  DeviceMobileIcon,
  QrCodeIcon,
} from "@phosphor-icons/react/ssr";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { DialogSteps, StepText } from "@/components/step-transition";
import { Button } from "@/components/ui/button";
import { DialogCancel, DialogContent } from "@/components/ui/dialog";

import type { AuthenticatorSecret } from "./authenticator-app";
import type { TwoFactorActions } from "./two-factor-content";

import { AuthDialogHeader } from "../../auth-dialog-header";
import { AuthenticatorKey, FirstCodeForm } from "./authenticator-app";

/**
 * Moving two-factor sign-in to another authenticator app: scan the new secret,
 * then confirm its first code. The current app works until then.
 */
export const ChangeAppDialogContent = ({
  onChanged,
  onClose,
  onConfirm,
  secret,
  uri,
}: AuthenticatorSecret & {
  /** The new app is in use; refresh what shows its status. */
  onChanged: () => Promise<void>;
  onClose: () => void;
  onConfirm: TwoFactorActions["confirmChange"];
}) => {
  const t = useTranslations("core.auth.settings.two_factor.change");
  const tErrors = useTranslations("core.global.errors");
  const [step, setStep] = React.useState<"code" | "scan">("scan");

  return (
    <DialogContent framed>
      <DialogSteps
        footer={
          <div className="flex flex-wrap items-center justify-around gap-x-3 gap-y-3">
            <DialogCancel />
            {step === "code" ? (
              <Button
                onClick={() => setStep("scan")}
                size="sm"
                type="button"
                variant="link"
              >
                <QrCodeIcon aria-hidden weight="duotone" />
                {t("show_qr")}
              </Button>
            ) : null}
          </div>
        }
        header={
          <AuthDialogHeader
            description={
              <StepText>
                {step === "scan" ? t("desc") : t("code_desc")}
              </StepText>
            }
            icon={DeviceMobileIcon}
            title={t("title")}
          />
        }
        step={step}
      >
        {step === "scan" ? (
          <div className="flex flex-col gap-4">
            <AuthenticatorKey secret={secret} uri={uri} />
            <Button
              onClick={() => {
                setStep("code");
              }}
            >
              <ArrowRightIcon aria-hidden="true" />
              {t("continue")}
            </Button>
          </div>
        ) : (
          <FirstCodeForm
            autoFocus
            onSubmit={async code => {
              const result = await onConfirm({ code });

              if (result.ok) {
                await onChanged();
                onClose();
                toast.success(t("success.title"), {
                  description: t("success.desc"),
                });

                return;
              }
              if (result.error === "mfa_invalid") return result.error;

              if (result.error === "setup_required") onClose();
              const isExpired = result.error === "setup_required";
              toast.error(
                isExpired ? t("start_again_title") : tErrors("title"),
                {
                  description: isExpired
                    ? t("start_again")
                    : tErrors("internal_server_error"),
                },
              );
            }}
            submitLabel={
              <>
                <DeviceMobileIcon aria-hidden="true" weight="duotone" />
                {t("submit")}
              </>
            }
          />
        )}
      </DialogSteps>
    </DialogContent>
  );
};
