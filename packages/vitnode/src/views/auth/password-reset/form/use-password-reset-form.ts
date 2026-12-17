import type { routeMiddlewareSchema } from "@vitnode/api/modules/middleware/middleware.schema";

import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import type {
  PasswordResetMutationResult,
  PasswordResetSubmitValues,
} from "./schema";

import { rememberEmail } from "../../remembered-email";
import { passwordResetFormOutcome } from "./schema";

export type { PasswordResetSubmitValues };

export type PasswordResetSubmit = (
  values: PasswordResetSubmitValues,
) => Promise<PasswordResetMutationResult>;

export type PasswordResetStep =
  | { email: string; kind: "sent" }
  | { kind: "form" }
  | { kind: "idle" };

const isEmailAddress = (value: string) => z.email().safeParse(value).success;

export const usePasswordReset = ({
  captcha,
  onRequestReset,
}: {
  captcha?: z.infer<typeof routeMiddlewareSchema>["captcha"];
  onRequestReset?: PasswordResetSubmit;
}) => {
  const tErrors = useTranslations("core.global.errors");
  const [step, setStep] = React.useState<PasswordResetStep>({ kind: "idle" });
  const [isSending, setIsSending] = React.useState(false);

  const send = async ({ captchaToken, email }: PasswordResetSubmitValues) => {
    if (!onRequestReset) {
      throw new Error("A password reset was started without onRequestReset.");
    }

    const outcome = passwordResetFormOutcome(
      await onRequestReset({ captchaToken, email }),
    );

    if (outcome.kind === "toast") {
      toast.error(tErrors("title"), {
        description: tErrors("internal_server_error"),
      });

      return;
    }

    setStep({ email, kind: "sent" });
  };

  const showForm = () => {
    setStep({ kind: "form" });
  };

  const start = async (email: unknown) => {
    rememberEmail(email);
    const address = typeof email === "string" ? email.trim() : "";

    if (captcha || !isEmailAddress(address)) {
      showForm();

      return;
    }

    setIsSending(true);

    try {
      await send({ captchaToken: "", email: address });
    } finally {
      setIsSending(false);
    }
  };

  return {
    back: () => {
      setStep({ kind: "idle" });
    },
    canRequest: !!onRequestReset,
    isSending,
    send,
    showForm,
    start,
    step,
  };
};

export type PasswordReset = ReturnType<typeof usePasswordReset>;
