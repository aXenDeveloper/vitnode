import { CheckIcon, FingerprintIcon, KeyRoundIcon } from "lucide-react";
import React from "react";
import { useTranslations } from "use-intl";
import { z } from "zod";

import type { AdminReauthRequest } from "@/lib/fetcher/admin-reauth";

import {
  AutoForm,
  AutoFormSubmitButton,
  setFormFieldError,
} from "@/components/form/auto-form";
import { AutoFormInput } from "@/components/form/fields/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { fetcherClient } from "@/lib/fetcher-client";
import { getPasskeyInBrowser } from "@/views/auth/passkeys/webauthn";

import { adminReauthActionKey, adminReauthTargetId } from "./reauth-actions";

type Step = "apply" | "expired" | "verify";
type Problem = "failed" | "passkey_cancelled" | "passkey_unsupported" | null;

/** What a confirmation request came back as. */
export type ReauthAnswer =
  | { kind: "confirmed" }
  | { kind: "expired" }
  | { kind: "failed" }
  | { kind: "throttled"; retryAt: number };

/** Reads a confirmation route's response without trusting more than it says. */
export const readReauthAnswer = async (
  response: Response,
  now = Date.now(),
): Promise<ReauthAnswer> => {
  if (response.ok) return { kind: "confirmed" };
  if (response.status === 429) {
    const seconds = Number(response.headers.get("retry-after"));

    return {
      kind: "throttled",
      retryAt:
        now + (Number.isFinite(seconds) && seconds > 0 ? seconds : 60) * 1000,
    };
  }
  if (response.status === 403) {
    const body = (await response.json().catch(() => null)) as null | {
      code?: string;
    };
    if (body?.code === "ADMIN_REAUTH_FAILED") return { kind: "failed" };
  }

  return { kind: "expired" };
};

const useSecondsUntil = (at: null | number): number => {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    if (at === null) return;
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 1000);

    return () => {
      clearInterval(timer);
    };
  }, [at]);

  return at === null ? 0 : Math.max(0, Math.ceil((at - now) / 1000));
};

/**
 * Asks the administrator to confirm their identity, then to apply the change
 * the server refused. The password lives only in this form and is gone when
 * the dialog closes; nothing about it reaches query state or storage.
 */
export const AdminReauthDialog = ({
  onClose,
  onExpired,
  request,
}: {
  onClose: (outcome: "confirmed" | "declined") => void;
  onExpired: () => void;
  request: AdminReauthRequest;
}) => {
  const t = useTranslations("admin.global.reauth");
  const tGlobal = useTranslations("core.global");
  const [step, setStep] = React.useState<Step>("verify");
  const [problem, setProblem] = React.useState<Problem>(null);
  const [retryAt, setRetryAt] = React.useState<null | number>(null);
  const [passkeyBusy, setPasskeyBusy] = React.useState(false);
  const secondsLeft = useSecondsUntil(retryAt);
  const throttled = secondsLeft > 0;
  const target = adminReauthTargetId(request.params);
  const hasPassword = request.methods.includes("password");
  const hasPasskey = request.methods.includes("passkey");

  const settle = (answer: ReauthAnswer): boolean => {
    if (answer.kind === "confirmed") {
      setProblem(null);
      setStep("apply");

      return true;
    }
    if (answer.kind === "throttled") setRetryAt(answer.retryAt);
    if (answer.kind === "failed") setProblem("failed");
    if (answer.kind === "expired") setStep("expired");

    return false;
  };

  const confirmWithPasskey = async () => {
    setPasskeyBusy(true);
    setProblem(null);
    try {
      const options = await fetcherClient({
        plugin: "@vitnode/core",
        method: "post",
        module: "admin/reauth",
        path: "/passkey/options",
      });
      if (!options.ok) {
        settle(await readReauthAnswer(options));

        return;
      }
      const ceremony = await getPasskeyInBrowser(await options.json());
      if (!ceremony.ok) {
        setProblem(
          ceremony.failure === "unsupported"
            ? "passkey_unsupported"
            : ceremony.failure === "cancelled"
              ? "passkey_cancelled"
              : "failed",
        );

        return;
      }
      settle(
        await readReauthAnswer(
          await fetcherClient({
            plugin: "@vitnode/core",
            method: "post",
            module: "admin/reauth",
            path: "/passkey/verify",
            args: { body: { response: ceremony.response } },
          }),
        ),
      );
    } finally {
      setPasskeyBusy(false);
    }
  };

  const formSchema = z.object({
    password: z.string().min(1, t("password_required")).default(""),
  });

  const close = (outcome: "confirmed" | "declined") => {
    if (step === "expired") onExpired();
    onClose(outcome);
  };

  return (
    <Dialog
      onOpenChange={open => {
        if (!open && !passkeyBusy) close("declined");
      }}
      open
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {step === "apply" ? t("apply_title") : t("title")}
          </DialogTitle>
          <DialogDescription className="text-pretty">
            {step === "apply" ? t("apply_desc") : t("desc")}
          </DialogDescription>
        </DialogHeader>

        <div className="bg-muted/50 flex flex-col gap-1 rounded-md px-3 py-2 text-sm leading-relaxed">
          <span className="font-medium">
            {t("change", {
              action: t(`actions.${adminReauthActionKey(request)}`),
            })}
          </span>
          {target && (
            <span className="text-muted-foreground">
              {t("target", { id: target })}
            </span>
          )}
        </div>

        {step === "expired" && (
          <Alert role="alert" variant="warning">
            <AlertDescription>{t("expired")}</AlertDescription>
          </Alert>
        )}

        {step === "verify" && request.methods.length === 0 && (
          <Alert role="alert" variant="warning">
            <AlertDescription>{t("no_method")}</AlertDescription>
          </Alert>
        )}

        {step === "verify" && (throttled || problem) && (
          <Alert aria-live="polite" role="alert" variant="destructive">
            <AlertDescription>
              {throttled
                ? t("throttled", { seconds: secondsLeft })
                : t(problem ?? "failed")}
            </AlertDescription>
          </Alert>
        )}

        {step === "verify" && hasPassword && (
          <AutoForm
            fields={[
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
            ]}
            formSchema={formSchema}
            layout={rendered => (
              <div className="flex flex-col gap-4">
                {rendered.password}
                <AutoFormSubmitButton
                  className="w-full"
                  disabled={throttled || passkeyBusy}
                >
                  <KeyRoundIcon aria-hidden="true" />
                  {t("confirm_password")}
                </AutoFormSubmitButton>
              </div>
            )}
            onSubmit={async ({ password }, form) => {
              setProblem(null);
              const answer = await readReauthAnswer(
                await fetcherClient({
                  plugin: "@vitnode/core",
                  method: "post",
                  module: "admin/reauth",
                  path: "/password",
                  args: { body: { password } },
                }),
              );
              if (!settle(answer) && answer.kind === "failed") {
                form.setFieldValue("password", "");
                setFormFieldError(form, "password", t("failed"));
              }
            }}
          />
        )}

        {step === "verify" && hasPasskey && (
          <Button
            className="w-full"
            disabled={throttled}
            isLoading={passkeyBusy}
            onClick={() => {
              void confirmWithPasskey();
            }}
            type="button"
            variant={hasPassword ? "outline" : "default"}
          >
            <FingerprintIcon aria-hidden="true" />
            {t("use_passkey")}
          </Button>
        )}

        <DialogFooter>
          <Button
            disabled={passkeyBusy}
            onClick={() => {
              close("declined");
            }}
            type="button"
            variant="outline"
          >
            {tGlobal("cancel")}
          </Button>
          {step === "apply" && (
            <Button
              autoFocus
              onClick={() => {
                close("confirmed");
              }}
              type="button"
            >
              <CheckIcon aria-hidden="true" />
              {t("apply")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
