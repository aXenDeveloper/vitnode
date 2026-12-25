import {
  ArrowLeftIcon,
  KeyIcon,
  QrCodeIcon,
  ShieldCheckIcon,
} from "@phosphor-icons/react/ssr";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type {
  MfaRotatedSignIn,
  MfaRotationResult,
} from "@/tanstack/auth/mfa-contract";

import { StepSwap } from "@/components/step-transition";
import { Button } from "@/components/ui/button";
import { useBeforeUnload } from "@/hooks/use-before-unload";

import type { MfaRotation } from "./schema";

import { AuthCard } from "../../auth-card";
import {
  AuthenticatorKey,
  FirstCodeForm,
} from "../../settings/two-factor/authenticator-app";
import {
  RecoveryCodeActions,
  RecoveryCodes,
} from "../../settings/two-factor/recovery-codes";

/**
 * Replaces an imported authenticator during a sign-in: scan the new secret,
 * confirm its first code, save the recovery codes. The old entry works until
 * the code is accepted, and nobody is signed in before the codes are saved.
 */
export const MfaRotationStep = ({
  actions,
  onCancel,
  rotation,
}: {
  actions: {
    /** `false` when the member has to sign in again. */
    finish: (signIn: MfaRotatedSignIn) => Promise<boolean>;
    rotate: (rotationToken: string, code: string) => Promise<MfaRotationResult>;
  };
  /** Back to the first step of the sign-in; the new secret is dropped. */
  onCancel: () => void;
  rotation: MfaRotation;
}) => {
  const t = useTranslations("core.auth.mfa_rotation");
  const tErrors = useTranslations("core.global.errors");
  const [done, setDone] = React.useState<null | {
    codes: string[];
    signIn: MfaRotatedSignIn;
  }>(null);
  const [pending, setPending] = React.useState<"leave" | "submit" | null>(null);

  // A second submit would answer "expired" and take the codes off the screen.
  // Stays set after a success: one that was already being validated comes late.
  const isRotating = React.useRef(false);

  // The code field sits low on a tall card: without this the codes replace it
  // above the top of the screen.
  const frameRef = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    if (!done) return;
    frameRef.current?.scrollIntoView({ behavior: "instant", block: "start" });
  }, [done]);

  useBeforeUnload(done !== null && pending !== "leave", t("codes.leave"));

  const submit = async (code: string): Promise<"mfa_invalid" | undefined> => {
    if (isRotating.current) return;
    isRotating.current = true;
    setPending("submit");
    let result: MfaRotationResult | undefined;
    try {
      result = await actions.rotate(rotation.rotationToken, code);
    } finally {
      isRotating.current = result?.ok ?? false;
      setPending(null);
    }

    if (result.ok) {
      setDone({ codes: result.recoveryCodes, signIn: result.signIn });

      return;
    }
    if (result.reason === "invalid") return "mfa_invalid";
    if (result.reason === "server_error") {
      toast.error(tErrors("title"), {
        description: tErrors("internal_server_error"),
      });

      return;
    }

    toast.error(t(`${result.reason}.title`), {
      description: t(`${result.reason}.desc`),
    });
    if (result.reason === "expired") onCancel();
  };

  const finish = async (signIn: MfaRotatedSignIn) => {
    setPending("leave");
    try {
      if (await actions.finish(signIn)) {
        toast.success(t("success.title"), { description: t("success.desc") });

        return;
      }
      toast.warning(t("sign_in_again.title"), {
        description: t("sign_in_again.desc"),
      });
      onCancel();
    } finally {
      setPending(null);
    }
  };

  return (
    <div className="scroll-mt-20" ref={frameRef}>
      <StepSwap step={done ? "codes" : "scan"}>
        {done ? (
          <AuthCard
            description={t("codes.desc")}
            footer={<RecoveryCodeActions codes={done.codes} />}
            form={
              <RecoveryCodes
                codes={done.codes}
                isLeaving={pending === "leave"}
                onDone={() => void finish(done.signIn)}
                standalone
              />
            }
            icon={KeyIcon}
            title={t("codes.title")}
          />
        ) : (
          <AuthCard
            description={t("scan.desc")}
            footer={
              <Button
                disabled={pending !== null}
                onClick={onCancel}
                size="sm"
                variant="link"
              >
                <ArrowLeftIcon aria-hidden className="rtl:rotate-180" />
                {t("scan.back")}
              </Button>
            }
            form={
              <div className="flex flex-col gap-4">
                <ol className="text-muted-foreground flex list-decimal flex-col gap-1 ps-5 text-sm leading-relaxed">
                  <li>{t("scan.step_scan")}</li>
                  <li>{t("scan.step_keep")}</li>
                  <li>{t("scan.step_code")}</li>
                </ol>
                <AuthenticatorKey secret={rotation.secret} uri={rotation.uri} />
                <FirstCodeForm
                  label={t("scan.code")}
                  onSubmit={submit}
                  submitLabel={
                    <>
                      <ShieldCheckIcon aria-hidden weight="duotone" />
                      {t("scan.submit")}
                    </>
                  }
                  wrongCode={t("scan.code_wrong")}
                />
              </div>
            }
            icon={QrCodeIcon}
            title={t("scan.title")}
          />
        )}
      </StepSwap>
    </div>
  );
};
