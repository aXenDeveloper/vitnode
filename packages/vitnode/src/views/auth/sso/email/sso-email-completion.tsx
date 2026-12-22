import {
  ArrowClockwiseIcon,
  EnvelopeIcon,
  PencilIcon,
} from "@phosphor-icons/react/ssr";
import { useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import { AutoForm } from "@/components/form/auto-form";
import { AutoFormInput } from "@/components/form/fields/input";
import { StepSwap } from "@/components/step-transition";
import { Button } from "@/components/ui/button";
import { InputGroupAddon } from "@/components/ui/input-group";

import type { SSOSendEmailLinkResult } from "./sso-email-mutations";

import { AuthCard } from "../../auth-card";
import { AUTH_HREF } from "../../auth-link";
import { EmailSentContent } from "../../verify-email/verify-email-content";
import { SsoNotice } from "../callback/sso-status";

export interface SSOEmailCompletionActions {
  sendLink: (email: string) => Promise<SSOSendEmailLinkResult>;
}

/**
 * Asks for an email address and sends a confirmation link to it, for a
 * provider that shared no verified address. The sign-in finishes when the
 * link is opened in this browser.
 */
export const SSOEmailCompletion = ({
  actions,
  emailSuggestion,
  footer,
  providerName,
  signInHref = AUTH_HREF.signIn,
}: {
  actions: SSOEmailCompletionActions;
  emailSuggestion: null | string;
  footer: React.ReactNode;
  providerName: () => React.ReactNode;
  signInHref?: string;
}) => {
  const t = useTranslations("core.auth.sso.email_completion");
  const tErrors = useTranslations("core.global.errors");
  const [address, setAddress] = useState(emailSuggestion ?? "");
  const [step, setStep] = useState<"edit" | "expired" | "sent">("edit");
  const [isResending, setIsResending] = useState(false);

  const emailSchema = z.object({
    email: z
      .email({ message: t("email.invalid") })
      .max(255)
      .default(address),
  });

  const send = async (email: string): Promise<boolean> => {
    const result = await actions.sendLink(email);
    if (result.ok) {
      setAddress(email);
      setStep("sent");

      return true;
    }
    if (result.failure === "invalid_pending") {
      setStep("expired");

      return false;
    }
    if (result.failure === "too_many_emails") {
      toast.error(t("errors.too_many_emails.title"), {
        description: t("errors.too_many_emails.desc"),
      });

      return false;
    }

    toast.error(tErrors("title"), {
      description: tErrors("internal_server_error"),
    });

    return false;
  };

  return (
    <StepSwap direction={step === "edit" ? "back" : "forward"} step={step}>
      {step === "expired" ? (
        <SsoNotice
          description={t.rich("errors.invalid_pending.desc", {
            provider: providerName,
          })}
          signInHref={signInHref}
          title={t("errors.invalid_pending.title")}
        />
      ) : step === "sent" ? (
        <AuthCard
          footer={
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
                <Button
                  isLoading={isResending}
                  onClick={async () => {
                    setIsResending(true);
                    try {
                      if (await send(address)) {
                        toast.success(t("sent.resent"), {
                          description: t("sent.resent_desc", {
                            email: address,
                          }),
                        });
                      }
                    } finally {
                      setIsResending(false);
                    }
                  }}
                  size="sm"
                  variant="link"
                >
                  <ArrowClockwiseIcon aria-hidden />
                  {t("sent.resend")}
                </Button>
                <Button
                  disabled={isResending}
                  onClick={() => {
                    setStep("edit");
                  }}
                  size="sm"
                  variant="link"
                >
                  <PencilIcon aria-hidden weight="duotone" />
                  {t("sent.change_email")}
                </Button>
              </div>
              <p>{footer}</p>
            </div>
          }
          form={
            <EmailSentContent
              description={t("sent.desc")}
              email={address}
              hint={t("sent.hint")}
              title={t("sent.title")}
            />
          }
        />
      ) : (
        <AuthCard
          description={t.rich("desc", { provider: providerName })}
          footer={footer}
          form={
            <AutoForm
              fields={[
                {
                  id: "email",
                  component: props => (
                    <AutoFormInput
                      {...props}
                      autoComplete="email"
                      autoFocus
                      inputMode="email"
                      label={t("email.label")}
                      type="email"
                    >
                      <InputGroupAddon>
                        <EnvelopeIcon aria-hidden weight="duotone" />
                      </InputGroupAddon>
                    </AutoFormInput>
                  ),
                },
              ]}
              formSchema={emailSchema}
              onSubmit={async ({ email }) => {
                await send(email);
              }}
              submitButtonProps={{
                className: "w-full",
                children: (
                  <>
                    <EnvelopeIcon aria-hidden weight="duotone" />
                    {t("email.submit")}
                  </>
                ),
              }}
            />
          }
          icon={EnvelopeIcon}
          title={t("title")}
        />
      )}
    </StepSwap>
  );
};
