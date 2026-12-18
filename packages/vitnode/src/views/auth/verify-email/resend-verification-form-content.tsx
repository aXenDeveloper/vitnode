import type { routeMiddlewareSchema } from "@vitnode/api/modules/middleware/middleware.schema";
import type z from "zod";

import { EnvelopeIcon, PencilIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";

import { AutoForm } from "@/components/form/auto-form";
import { AutoFormInput } from "@/components/form/fields/input";
import { StepSwap } from "@/components/step-transition";
import { Button } from "@/components/ui/button";
import { InputGroupAddon } from "@/components/ui/input-group";

import type {
  ResendVerificationFormSchema,
  ResendVerificationSubmit,
} from "./schema";

import { AuthCard } from "../auth-card";
import { readRememberedEmail } from "../remembered-email";
import { createResendVerificationFormSchema } from "./schema";
import { BackToSignIn, EmailSentContent } from "./verify-email-content";

export type { ResendVerificationSubmit };

export const ResendVerificationFormContent = ({
  captcha,
  onResend,
}: {
  captcha: z.infer<typeof routeMiddlewareSchema>["captcha"];
  onResend: ResendVerificationSubmit;
}) => {
  const t = useTranslations("core.auth.verify_email.resend");
  const tSignUp = useTranslations("core.auth.sign_up");
  const tErrors = useTranslations("core.global.errors");
  const [step, setStep] = React.useState(() => ({
    email: readRememberedEmail(),
    sent: false,
  }));

  const formSchema = createResendVerificationFormSchema(
    { invalidEmail: tSignUp("email.invalid") },
    { defaultEmail: step.email },
  );

  const onSubmit: AutoFormOnSubmit<ResendVerificationFormSchema> = async (
    { email },
    _form,
    { captchaToken },
  ) => {
    const result = await onResend({ captchaToken, email });

    if (result?.message) {
      toast.error(tErrors("title"), {
        description: tErrors("internal_server_error"),
      });

      return;
    }

    setStep({ email, sent: true });
  };

  return (
    <StepSwap
      direction={step.sent ? "forward" : "back"}
      step={step.sent ? "sent" : "request"}
    >
      {step.sent ? (
        <AuthCard
          footer={
            <div className="flex flex-wrap items-center justify-between gap-2">
              <BackToSignIn />
              <Button
                onClick={() => {
                  setStep({ ...step, sent: false });
                }}
                size="sm"
                type="button"
                variant="link"
              >
                <PencilIcon aria-hidden weight="duotone" />
                {t("confirmation.edit")}
              </Button>
            </div>
          }
          form={
            <EmailSentContent
              description={t("confirmation.desc")}
              email={step.email}
              hint={t("confirmation.check_spam")}
              title={t("confirmation.title")}
            />
          }
        />
      ) : (
        <AuthCard
          description={t("desc")}
          footer={<BackToSignIn />}
          form={
            <AutoForm
              captcha={captcha}
              fields={[
                {
                  id: "email",
                  component: props => (
                    <AutoFormInput
                      {...props}
                      autoComplete="email"
                      autoFocus
                      inputMode="email"
                      label={tSignUp("email.label")}
                    >
                      <InputGroupAddon>
                        <EnvelopeIcon aria-hidden weight="duotone" />
                      </InputGroupAddon>
                    </AutoFormInput>
                  ),
                },
              ]}
              formSchema={formSchema}
              onSubmit={onSubmit}
              submitButtonProps={{
                className: "w-full",
                children: (
                  <>
                    <EnvelopeIcon aria-hidden weight="duotone" />
                    {t("submit")}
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
