import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { TwoFactorActions } from "@/views/auth/settings/two-factor/two-factor-content";

import { StepSwap } from "@/components/step-transition";
import { Button } from "@/components/ui/button";
import { useBeforeUnload } from "@/hooks/use-before-unload";
import { ArrowLeftIcon } from "@/icons/arrow-left";
import { DeviceMobileIcon } from "@/icons/device-mobile";
import { KeyIcon } from "@/icons/key";
import { QrCodeIcon } from "@/icons/qr-code";
import { ShieldCheckIcon } from "@/icons/shield-check";
import { SignOutIcon } from "@/icons/sign-out";
import { AuthCard, AuthFrame } from "@/views/auth/auth-card";
import {
  RecoveryCodeActions,
  RecoveryCodes,
} from "@/views/auth/settings/two-factor/recovery-codes";
import {
  SetupScan,
  type SetupStep,
  SetupVerification,
} from "@/views/auth/settings/two-factor/setup-steps";

const STEPS = [
  { icon: DeviceMobileIcon, id: "app" },
  { icon: QrCodeIcon, id: "scan" },
  { icon: KeyIcon, id: "codes" },
] as const;

const SetupInstructions = () => {
  const t = useTranslations("core.auth.mfa_required.steps");

  return (
    <ol aria-label={t("label")} className="flex flex-col gap-4">
      {STEPS.map(({ icon: Icon, id }) => (
        <li className="flex items-start gap-3" key={id}>
          <span className="bg-muted text-muted-foreground flex size-9 shrink-0 items-center justify-center rounded-lg">
            <Icon aria-hidden className="size-4.5" />
          </span>
          <div className="flex min-w-0 flex-col gap-0.5 text-sm">
            <span className="font-medium">{t(`${id}.title`)}</span>
            <span className="text-muted-foreground leading-relaxed text-pretty">
              {t(`${id}.desc`)}
            </span>
          </div>
        </li>
      ))}
    </ol>
  );
};

/** Required enrollment uses the same steps as Settings, in a standalone frame. */
export const TwoFactorSetupScreen = ({
  actions,
  description,
  hasPassword,
  onDone,
  onSignOut,
}: {
  actions: Pick<TwoFactorActions, "enable" | "setup">;
  description: string;
  hasPassword: boolean;
  /** Refreshes the session only after the recovery codes have been saved. */
  onDone: () => Promise<void>;
  onSignOut: () => Promise<{ ok: boolean }>;
}) => {
  const t = useTranslations("core.auth.mfa_required");
  const tSetup = useTranslations("core.auth.settings.two_factor.setup");
  const tGlobal = useTranslations("core.global");
  const [step, setStep] = React.useState<SetupStep>({ kind: "verify" });
  const [pending, setPending] = React.useState<
    "leave" | "sign-out" | "submit" | null
  >(null);

  useBeforeUnload(
    step.kind === "codes" && pending !== "leave",
    t("save_codes.desc"),
  );

  const submit = async <T,>(request: Promise<T>) => {
    setPending("submit");
    try {
      return await request;
    } finally {
      setPending(null);
    }
  };

  const finish = async () => {
    setPending("leave");
    try {
      toast.success(tSetup("success.title"), {
        description: tSetup("success.desc"),
      });
      await onDone();
    } finally {
      setPending(null);
    }
  };

  const signOut = async () => {
    setPending("sign-out");
    try {
      const result = await onSignOut();
      if (!result.ok) {
        toast.error(tGlobal("errors.title"), {
          description: tGlobal("errors.internal_server_error"),
        });
      }
    } finally {
      setPending(null);
    }
  };

  const signOutButton = (
    <Button
      disabled={pending !== null}
      isLoading={pending === "sign-out"}
      onClick={() => void signOut()}
      size="sm"
      variant="link"
    >
      <SignOutIcon aria-hidden />
      {t("sign_out")}
    </Button>
  );

  return (
    <main>
      <AuthFrame standalone>
        <StepSwap
          direction={step.kind === "verify" ? "back" : "forward"}
          step={step.kind}
        >
          {step.kind === "verify" ? (
            <AuthCard
              description={description}
              footer={signOutButton}
              form={
                <SetupVerification
                  disabled={pending === "sign-out"}
                  hasPassword={hasPassword}
                  onSetup={async body => await submit(actions.setup(body))}
                  onStarted={({ secret, uri }) => {
                    setStep({ kind: "scan", secret, uri });
                  }}
                  submitLabel={
                    <>
                      <ShieldCheckIcon aria-hidden />
                      {t("action")}
                    </>
                  }
                />
              }
              icon={ShieldCheckIcon}
              notice={<SetupInstructions />}
              title={t("title")}
            />
          ) : null}
          {step.kind === "scan" ? (
            <AuthCard
              description={tSetup("scan.step_code")}
              footer={
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Button
                    disabled={pending !== null}
                    onClick={() => {
                      setStep({ kind: "verify" });
                    }}
                    size="sm"
                    variant="link"
                  >
                    <ArrowLeftIcon aria-hidden className="rtl:rotate-180" />
                    {tGlobal("go_back")}
                  </Button>
                  {signOutButton}
                </div>
              }
              form={
                <SetupScan
                  disabled={pending === "sign-out"}
                  onEnable={async body => await submit(actions.enable(body))}
                  onEnabled={codes => {
                    setStep({ codes, kind: "codes" });
                  }}
                  secret={step.secret}
                  standalone
                  uri={step.uri}
                />
              }
              icon={QrCodeIcon}
              title={t("steps.scan.title")}
            />
          ) : null}
          {step.kind === "codes" ? (
            <AuthCard
              description={t("codes_desc")}
              footer={<RecoveryCodeActions codes={step.codes} />}
              form={
                <RecoveryCodes
                  codes={step.codes}
                  isLeaving={pending === "leave"}
                  onDone={() => void finish()}
                  standalone
                />
              }
              icon={KeyIcon}
              title={tSetup("codes_title")}
            />
          ) : null}
        </StepSwap>
      </AuthFrame>
    </main>
  );
};
